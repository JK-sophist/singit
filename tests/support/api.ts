import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { request as pwRequest, type APIRequestContext, type Page } from "@playwright/test";
import { LEGAL_VERSION } from "../../src/content/legal";
import { authState, demoPassword, type DemoHandle } from "./env";

/**
 * 테스트 데이터 준비 도우미. 검사용 DB는 모든 테스트가 함께 쓰므로,
 * 상태를 바꾸는 테스트는 시연 데이터 대신 여기서 만든 자기 계정·곡·챌린지를 쓴다.
 */

export const BASE = () => process.env.E2E_BASE_URL?.replace(/\/$/, "") ?? `http://localhost:${process.env.E2E_PORT ?? 3100}`;
/** 가입 필수 동의 */
export const AGREE = { agreeTerms: true, agreePrivacy: true, legalVersion: LEGAL_VERSION };
const uniq = () => `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;

export interface Client {
  ctx: APIRequestContext;
  csrf: string;
  get<T = unknown>(p: string): Promise<T>;
  post<T = unknown>(p: string, data?: unknown, method?: "POST" | "PATCH" | "PUT"): Promise<T>;
  upload<T = unknown>(p: string, multipart: Record<string, string | { name: string; mimeType: string; buffer: Buffer }>): Promise<T>;
  storageState(): ReturnType<APIRequestContext["storageState"]>;
}

async function unwrap<T>(res: Awaited<ReturnType<APIRequestContext["get"]>>, what: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: unknown } | null;
  if (!res.ok() || !body?.ok) throw new Error(`${what} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data as T;
}

export async function client(storageState?: string | Awaited<ReturnType<APIRequestContext["storageState"]>>): Promise<Client> {
  const base = BASE();
  const ctx = await pwRequest.newContext({ baseURL: base, storageState, extraHTTPHeaders: { origin: base } });
  const me = await unwrap<{ csrfToken: string }>(await ctx.get("/api/auth/me"), "GET /api/auth/me");
  const csrf = me.csrfToken;
  return {
    ctx,
    csrf,
    get: async (p) => unwrap(await ctx.get(p), `GET ${p}`),
    post: async (p, data, method = "POST") => unwrap(await ctx.fetch(p, { method, data: data ?? {}, headers: { "x-csrf-token": csrf } }), `${method} ${p}`),
    upload: async (p, multipart) => unwrap(await ctx.post(p, { multipart, headers: { "x-csrf-token": csrf } }), `POST ${p}`),
    storageState: () => ctx.storageState(),
  };
}

export const asDemo = (h: DemoHandle) => client(authState(h));

export interface TestUser {
  id: string;
  handle: string;
  name: string;
  email: string;
  password: string;
  api: Client;
}

/** 새 계정을 만들고 로그인된 API 클라이언트를 돌려준다 */
export async function newUser(name = "검사"): Promise<TestUser> {
  const api = await client();
  const id = uniq();
  const handle = `t_${id}`.slice(0, 20);
  const email = `${handle}@example.test`;
  const password = `Pw-${randomBytes(9).toString("base64url")}`;
  const r = await api.post<{ user: { id: string } }>("/api/auth/register", { email, password, handle, name: `${name}${id.slice(-4)}`, ...AGREE });
  return { id: r.user.id, handle, name: `${name}${id.slice(-4)}`, email, password, api };
}

/** 현재 페이지(브라우저 컨텍스트)를 이 사용자로 로그인시킨다: API로 받은 세션 쿠키를 옮긴다 */
export async function loginAs(page: Page, who: TestUser | DemoHandle) {
  const state = typeof who === "string" ? (await (await asDemo(who)).storageState()) : await who.api.storageState();
  await page.context().clearCookies();
  await page.context().addCookies(state.cookies);
}

/** 매번 해시가 다른 실제 MP3(시연 톤 뒤에 임의 바이트를 붙임) */
export function uniqueMp3(tone = 1001): Buffer {
  const base = readFileSync(path.join(process.cwd(), `demo/media/tone-${tone}.mp3`));
  return Buffer.concat([base, randomBytes(32)]);
}

export interface SongDto {
  id: string;
  number: number;
  title: string;
  rightsStatus: string;
  moderationStatus: string;
  coverPolicy: string;
  audioUrl?: string | null;
  mrUrl?: string | null;
  integrity: { sha256: string; registeredAt: string; clock: string };
}

export async function uploadSong(
  owner: TestUser,
  opts: { title?: string; coverOpen?: boolean; mp3?: Buffer; mr?: boolean; genre?: string; ai?: boolean } = {},
): Promise<SongDto> {
  const title = opts.title ?? `검사곡 ${uniq()}`;
  const form: Record<string, string | { name: string; mimeType: string; buffer: Buffer }> = {
    title,
    genre: opts.genre ?? "발라드",
    voice: "목소리 무관",
    bpm: "80",
    lyrics: `${title} 첫 줄\n둘째 줄`,
    lyricLine: "",
    origin: opts.ai ? "ai" : "original",
    aiTool: opts.ai ? "AI 음악 생성 도구 C" : "",
    aiPlan: opts.ai ? "무료 플랜" : "",
    licenseNote: "직접 작사·작곡",
    coverOpen: String(opts.coverOpen ?? true),
    rightsAgree: "true",
    audio: { name: "song.mp3", mimeType: "audio/mpeg", buffer: opts.mp3 ?? uniqueMp3() },
  };
  // MR은 필수(D-53). mr: false는 MR 없이 보내는 거부 검사용
  if (opts.mr !== false) form.mr = { name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1002) };
  return owner.api.upload<SongDto>("/api/songs", form);
}

/** 곡 응답의 MR 파일 ID(운영자 확인에 필수, D-53) */
export const mrIdOf = (s: { mrUrl?: string | null }) => s.mrUrl?.split("/").pop();

/** 곡을 올리고 운영자가 확인해 공개한다 */
export async function publicSong(owner: TestUser, opts: Parameters<typeof uploadSong>[1] = {}): Promise<SongDto> {
  const s = await uploadSong(owner, opts);
  const admin = await asDemo("demoadmin");
  await admin.post(`/api/admin/songs/${s.id}/rights`, { to: "confirmed", reason: "", mrId: mrIdOf(s) });
  return { ...s, rightsStatus: "confirmed" };
}

export function futureDate(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export interface ChallengeDto {
  id: string;
  status: string;
  deadline: string;
  title: string;
}

export async function newChallenge(owner: TestUser, songId: string, opts: { publish?: boolean; title?: string; reward?: string; days?: number } = {}) {
  return owner.api.post<ChallengeDto>("/api/challenges", {
    songId,
    title: opts.title ?? `검사 챌린지 ${uniq()}`,
    description: "검사용 챌린지",
    rewardOffer: opts.reward ?? "",
    deadlineDate: futureDate(opts.days ?? 120),
    publish: opts.publish ?? true,
  });
}

let videoSeq = 0;
/** 매번 다른 유효 YouTube 주소(11자 영상 ID) */
export function youtubeUrl(): string {
  const id = `${randomBytes(6).toString("base64url")}${(videoSeq++).toString(36)}`.replace(/[^A-Za-z0-9_-]/g, "a").padEnd(11, "x").slice(0, 11);
  return `https://youtu.be/${id}`;
}

export async function addCover(singer: TestUser, songId: string, challengeId?: string) {
  return singer.api.post<{ id: string }>("/api/covers", { songId, url: youtubeUrl(), note: "", challengeId: challengeId ?? null, agree: true });
}

export { demoPassword };
