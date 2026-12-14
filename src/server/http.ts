/**
 * API 라우트 공통 래퍼.
 * - 응답 형식: 성공 { ok: true, data } / 실패 { ok: false, error: { code, message, fields? } }
 * - 모든 핸들러를 요청 시점에 실행(connection) — Cache Components의 사전 렌더 대상에서 제외
 * - 상태 변경 메서드는 CSRF 검사, auth 옵션으로 로그인·관리자 확인
 * - 예상하지 못한 오류는 내부 정보 없이 500으로 돌려주고, 요청 ID와 함께 기록
 */
import { randomUUID } from "node:crypto";
import { connection, NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { ApiError, badRequest, forbidden, unauthorized } from "./errors";
import { log } from "./log";
import { checkCsrf, readSession, type SessionUser } from "./session";

export type AuthMode = "public" | "user" | "admin";

export interface Ctx<P> {
  req: NextRequest;
  params: P;
  user: SessionUser | null;
  ip: string;
  requestId: string;
}

export interface AuthedCtx<P> extends Ctx<P> {
  user: SessionUser;
}

type Handler<P, A extends AuthMode> = (ctx: A extends "public" ? Ctx<P> : AuthedCtx<P>) => Promise<Response | unknown>;

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** 클라이언트 IP. 앞단 프록시가 없으면 Next가 소켓 주소를 x-forwarded-for로 채운다.
 *  클라이언트가 헤더를 직접 보내면 위조될 수 있으므로, IP 기준 제한에는 항상 계정·전체 기준 제한을 함께 둔다. */
export function clientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for") ?? "";
  const last = xff.split(",").map((s) => s.trim()).filter(Boolean).pop();
  return (last ?? "unknown").slice(0, 64);
}

export function api<P = Record<string, never>, A extends AuthMode = "public">(
  opts: { auth?: A; csrf?: boolean },
  handler: Handler<P, A>,
) {
  return async (req: NextRequest, routeCtx?: { params: Promise<P> }): Promise<Response> => {
    await connection();
    const requestId = randomUUID();
    const started = Date.now();
    const ip = clientIp(req);
    let user: SessionUser | null = null;
    let res: Response;
    try {
      if (MUTATING.has(req.method) && opts.csrf !== false) {
        const why = checkCsrf(req);
        if (why) throw new ApiError(403, "CSRF", "요청을 확인할 수 없어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.");
      }
      user = await readSession(req);
      const mode = opts.auth ?? "public";
      if (mode !== "public" && !user) throw unauthorized();
      if (mode === "admin" && user?.role !== "ADMIN") throw forbidden("운영자만 할 수 있어요.");
      const params = (routeCtx ? await routeCtx.params : {}) as P;
      const out = await handler({ req, params, user, ip, requestId } as never);
      res = out instanceof Response ? out : NextResponse.json({ ok: true, data: out ?? null });
    } catch (err) {
      res = toErrorResponse(err, requestId);
    }
    res.headers.set("x-request-id", requestId);
    res.headers.set("cache-control", res.headers.get("cache-control") ?? "no-store");
    log.info("api", {
      requestId,
      method: req.method,
      path: new URL(req.url).pathname,
      status: res.status,
      ms: Date.now() - started,
      userId: user?.id,
    });
    return res;
  };
}

export function toErrorResponse(err: unknown, requestId: string): Response {
  if (err instanceof ApiError) {
    const r = NextResponse.json(
      { ok: false, error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } },
      { status: err.status },
    );
    for (const [k, v] of Object.entries(err.headers ?? {})) r.headers.set(k, v);
    return r;
  }
  log.error("api.unhandled", { requestId, error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack?.split("\n").slice(0, 6).join(" | ") } : String(err) });
  return NextResponse.json(
    { ok: false, error: { code: "INTERNAL", message: `잠시 후 다시 시도해 주세요. (요청 ID ${requestId.slice(0, 8)})` } },
    { status: 500 },
  );
}

/** JSON 본문 읽기 + zod 검증. 크기 상한 기본 64KB */
export async function readJson<T extends z.ZodType>(req: NextRequest, schema: T, maxBytes = 64 * 1024): Promise<z.infer<T>> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "JSON 형식으로 보내 주세요.");
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new ApiError(413, "TOO_LARGE", "요청이 너무 커요.");
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) throw new ApiError(413, "TOO_LARGE", "요청이 너무 커요.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw badRequest("JSON 형식이 올바르지 않아요.");
  }
  return parseWith(schema, raw);
}

export function parseWith<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    throw badRequest(Object.values(fields)[0] ?? "입력값을 확인해 주세요.", fields);
  }
  return r.data;
}

/** 쿼리 문자열 → 객체 (같은 키는 마지막 값) */
export function queryOf(req: NextRequest): Record<string, string> {
  return Object.fromEntries(new URL(req.url).searchParams.entries());
}
