/**
 * 세션: 무작위 32바이트 토큰을 HttpOnly 쿠키로 주고, DB에는 SHA-256만 저장한다. 유효기간 30일.
 * CSRF: 이중 제출 토큰(읽기 가능한 쿠키 + x-csrf-token 헤더 일치) + Origin 확인.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { db } from "./db";
import { env } from "./env";

export const SESSION_COOKIE = "singit_session";
export const CSRF_COOKIE = "singit_csrf";
export const CSRF_HEADER = "x-csrf-token";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string;
  handle: string;
  name: string;
  bio: string;
  role: "USER" | "ADMIN";
  isDemo: boolean;
  sessionId: string;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export function isSecureRequest(req: NextRequest): boolean {
  const mode = env().COOKIE_SECURE;
  if (mode !== "auto") return mode === "true";
  return (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  // 다시 쓰이지 않는 만료 세션은 읽을 때 지워지지 않으므로 로그인할 때 함께 정리한다(개인정보 보관 최소화)
  await db().session.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  await db().session.create({ data: { tokenHash: sha256(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function readSession(req: NextRequest): Promise<SessionUser | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await db().session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt.getTime() <= now || s.user.status !== "ACTIVE") {
    await db().session.delete({ where: { id: s.id } }).catch(() => undefined);
    return null;
  }
  if (now - s.lastSeenAt.getTime() > 10 * 60_000) {
    await db().session.update({ where: { id: s.id }, data: { lastSeenAt: new Date(now) } }).catch(() => undefined);
  }
  const u = s.user;
  return { id: u.id, email: u.email, handle: u.handle, name: u.name, bio: u.bio, role: u.role, isDemo: u.isDemo, sessionId: s.id };
}

export async function destroySession(sessionId: string) {
  await db().session.delete({ where: { id: sessionId } }).catch(() => undefined);
}

/** 상태를 바꾸는 요청의 CSRF 검사. 실패 사유를 돌려준다(null이면 통과). */
export function checkCsrf(req: NextRequest): string | null {
  const cookie = req.cookies.get(CSRF_COOKIE)?.value ?? "";
  const header = req.headers.get(CSRF_HEADER) ?? "";
  if (!cookie || !header || cookie.length !== header.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) {
    return "csrf-token";
  }
  const origin = req.headers.get("origin");
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      return "origin";
    }
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
    if (originHost !== host) return "origin";
  } else if (req.headers.get("sec-fetch-site") === "cross-site") {
    return "cross-site";
  }
  return null;
}

/** 세션·CSRF 쿠키 설정 */
export function setSessionCookie(res: { cookies: { set: (name: string, value: string, opts: object) => void } }, req: NextRequest, token: string, expiresAt: Date) {
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: isSecureRequest(req), path: "/", expires: expiresAt });
}

export function clearSessionCookie(res: { cookies: { set: (name: string, value: string, opts: object) => void } }, req: NextRequest) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: isSecureRequest(req), path: "/", maxAge: 0 });
}

/** CSRF 토큰 쿠키(스크립트에서 읽어 헤더로 다시 보냄). 없을 때만 새로 만든다. */
export function ensureCsrfCookie(res: { cookies: { set: (name: string, value: string, opts: object) => void } }, req: NextRequest): string {
  const existing = req.cookies.get(CSRF_COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{43}$/.test(existing)) return existing;
  const token = newToken();
  res.cookies.set(CSRF_COOKIE, token, { httpOnly: false, sameSite: "strict", secure: isSecureRequest(req), path: "/", maxAge: 60 * 60 * 24 * 30 });
  return token;
}
