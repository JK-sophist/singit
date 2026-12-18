import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, request, test } from "@playwright/test";
import pg from "pg";
import { dbQuery } from "../support/db";
import { addCover, AGREE, asDemo, BASE, client, mrIdOf, newChallenge, newUser, publicSong, uniqueMp3, uploadSong, youtubeUrl } from "../support/api";
import { demoEmail, testEnv } from "../support/env";

/**
 * API·통합 검사(실제 서버 + 검사용 DB). 보안 요구사항을 요청 단위로 확인한다.
 * 응답 형식: 성공 { ok: true, data }, 실패 { ok: false, error: { code, message, fields?, requestId } }
 */

const raw = () => request.newContext({ baseURL: BASE() });
const errOf = async (res: { json: () => Promise<unknown> }) => ((await res.json()) as { error: { code: string; message: string; fields?: Record<string, string> } }).error;

test.describe("CSRF", () => {
  test("변경 요청은 쿠키와 같은 x-csrf-token, 같은 출처일 때만 받는다", async () => {
    const ctx = await raw();
    await ctx.get("/api/auth/me"); // CSRF 쿠키 발급
    const body = { email: "x@example.test", password: "whatever-123" };
    expect((await ctx.post("/api/auth/login", { data: body })).status()).toBe(403); // 헤더 없음
    expect(await errOf(await ctx.post("/api/auth/login", { data: body, headers: { "x-csrf-token": "wrong" } }))).toMatchObject({ code: "CSRF" });
    const token = (await ctx.storageState()).cookies.find((c) => c.name === "singit_csrf")!.value;
    expect((await ctx.post("/api/auth/login", { data: body, headers: { "x-csrf-token": token, origin: "https://evil.example" } })).status()).toBe(403);
    expect((await ctx.post("/api/auth/login", { data: body, headers: { "x-csrf-token": token, "sec-fetch-site": "cross-site" } })).status()).toBe(403);
    // 올바른 토큰이면 CSRF는 통과하고 인증 단계에서 일반 오류
    expect((await ctx.post("/api/auth/login", { data: body, headers: { "x-csrf-token": token, origin: BASE() } })).status()).toBe(401);
    const cookie = (await ctx.storageState()).cookies.find((c) => c.name === "singit_csrf")!;
    expect(cookie.sameSite).toBe("Strict");
  });
});

test.describe("인증·세션", () => {
  test("회원가입 입력 검증: 필드별 오류, 아이디·이메일이 든 비밀번호 거부, 이름의 꺾쇠 거부", async () => {
    const c = await client();
    const bad = await c.ctx.post("/api/auth/register", { data: { email: "nope", password: "short", handle: "A!", name: "", ...AGREE }, headers: { "x-csrf-token": c.csrf } });
    expect(bad.status()).toBe(400);
    expect(Object.keys((await errOf(bad)).fields ?? {})).toEqual(expect.arrayContaining(["email", "password", "handle", "name"]));
    const h = `u_${randomBytes(4).toString("hex")}`;
    const withHandle = await c.ctx.post("/api/auth/register", { data: { email: `${h}@example.test`, password: `${h}-password`, handle: h, name: "검사", ...AGREE }, headers: { "x-csrf-token": c.csrf } });
    expect(withHandle.status()).toBe(400);
    const xss = await c.ctx.post("/api/auth/register", { data: { email: `${h}x@example.test`, password: "long-enough-pw-1", handle: `${h}x`, name: "<script>", ...AGREE }, headers: { "x-csrf-token": c.csrf } });
    expect(xss.status()).toBe(400);
  });

  test("세션 쿠키는 HttpOnly·SameSite=Lax이고 DB에는 토큰 해시만 저장된다, 응답에 비밀번호 해시가 없다", async () => {
    const u = await newUser();
    const state = await u.api.storageState();
    const session = state.cookies.find((c) => c.name === "singit_session")!;
    expect(session.httpOnly).toBe(true);
    expect(session.sameSite).toBe("Lax");
    const me = await u.api.get<{ user: Record<string, unknown> }>("/api/auth/me");
    expect(JSON.stringify(me)).not.toMatch(/passwordHash|scrypt\$/);
    const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await db.connect();
    try {
      const rows = await db.query(`SELECT "tokenHash" FROM "Session" WHERE "userId" = $1`, [u.id]);
      expect(rows.rows.length).toBeGreaterThan(0);
      for (const r of rows.rows) expect(r.tokenHash).not.toBe(session.value);
      const pw = await db.query(`SELECT "passwordHash" FROM "User" WHERE "id" = $1`, [u.id]);
      expect(pw.rows[0].passwordHash).toMatch(/^scrypt\$/);
      expect(pw.rows[0].passwordHash).not.toContain(u.password);
    } finally {
      await db.end();
    }
  });

  test("로그인 실패는 계정 존재 여부와 상관없이 같은 문구, 로그아웃하면 세션이 끝난다", async () => {
    const u = await newUser();
    const c = await client();
    const a = await c.ctx.post("/api/auth/login", { data: { email: u.email, password: "wrong-password-1" }, headers: { "x-csrf-token": c.csrf } });
    const b = await c.ctx.post("/api/auth/login", { data: { email: "nobody@example.test", password: "wrong-password-1" }, headers: { "x-csrf-token": c.csrf } });
    expect(a.status()).toBe(401);
    expect(b.status()).toBe(401);
    expect((await errOf(a)).message).toBe((await errOf(b)).message);
    await u.api.post("/api/auth/logout");
    expect((await u.api.ctx.get("/api/me")).status()).toBe(401);
  });

  test("로그인 요청 제한: 같은 계정에 실패가 이어지면 429와 Retry-After (엔드포인트 연결 확인)", async () => {
    // 검사 서버는 요청 제한 배수가 testEnv()의 RATE_LIMIT_SCALE이다(계정 10회 × 배수). 운영 숫자는 unit/rate-limit.spec.ts
    test.setTimeout(180_000);
    const max = 10 * Number(testEnv().RATE_LIMIT_SCALE) + 1;
    const c = await client();
    const email = `rate_${randomBytes(4).toString("hex")}@example.test`;
    let last = 0;
    let retryAfter: string | undefined;
    // 고정 창(15분) 경계를 지나면 횟수가 처음부터 다시 세어진다. 경계는 한 번만 지날 수 있으므로 두 창 분량까지 시도한다
    for (let i = 0; i < 2 * max && last !== 429; i++) {
      const r = await c.ctx.post("/api/auth/login", { data: { email, password: "wrong-password-1" }, headers: { "x-csrf-token": c.csrf } });
      last = r.status();
      retryAfter = r.headers()["retry-after"];
    }
    expect(last).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });
});

test.describe("사용자별 접근 권한(IDOR)", () => {
  test("남의 곡·비공개 곡·챌린지·신고를 조회하거나 바꿀 수 없다", async () => {
    const owner = await newUser("주인");
    const other = await newUser("타인");
    const priv = await uploadSong(owner); // 권리 확인 대기 = 비공개
    const pub = await publicSong(owner);
    const anon = await client();

    // 비공개 곡: 소유자만
    expect((await owner.api.ctx.get(`/api/songs/${priv.id}`)).status()).toBe(200);
    expect((await other.api.ctx.get(`/api/songs/${priv.id}`)).status()).toBe(404);
    expect((await anon.ctx.get(`/api/songs/${priv.id}`)).status()).toBe(404);
    expect((await other.api.ctx.get(`/api/me/songs/${priv.id}`)).status()).toBe(404);
    expect((await other.api.ctx.get(`/api/me/songs/${pub.id}`)).status()).toBe(403);

    // 비공개 곡 음원: 소유자만
    const ownBundle = await owner.api.get<{ songs: { audioUrl: string }[] }>(`/api/songs/${priv.id}`);
    const media = ownBundle.songs[0].audioUrl;
    expect((await owner.api.ctx.get(media)).status()).toBe(200);
    expect((await other.api.ctx.get(media)).status()).toBe(404);
    expect((await anon.ctx.get(media)).status()).toBe(404);

    // 남의 곡 수정·권리 보완·MR 등록
    const h = { "x-csrf-token": other.api.csrf };
    expect([403, 404]).toContain((await other.api.ctx.patch(`/api/songs/${pub.id}`, { data: { coverPolicy: "closed" }, headers: h })).status());
    expect((await other.api.ctx.post(`/api/songs/${priv.id}/rights`, { data: { origin: "original", licenseNote: "x", reason: "x" }, headers: h })).status()).toBe(404);
    expect([403, 404]).toContain(
      (await other.api.ctx.post(`/api/songs/${pub.id}/mr`, { multipart: { mr: { name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3() } }, headers: h })).status(),
    );
    // 남의 곡으로 챌린지 만들기, 남의 챌린지 상태 바꾸기·수정
    expect((await other.api.ctx.post("/api/challenges", { data: { songId: pub.id, title: "x", deadlineDate: "2030-01-01" }, headers: h })).status()).toBe(403);
    const ch = await newChallenge(owner, pub.id);
    expect([403, 404]).toContain((await other.api.ctx.post(`/api/challenges/${ch.id}/transition`, { data: { to: "cancelled" }, headers: h })).status());
    expect([403, 404]).toContain((await other.api.ctx.patch(`/api/challenges/${ch.id}`, { data: { description: "x" }, headers: h })).status());
    // 작성 중 챌린지는 남에게 없음
    const draft = await newChallenge(owner, pub.id, { publish: false });
    expect((await other.api.ctx.get(`/api/challenges/${draft.id}`)).status()).toBe(404);
    // 남의 신고에 소명할 수 없다
    const singer = await newUser("가창");
    const cover = await addCover(singer, pub.id);
    const r = await other.api.post<{ id: string }>("/api/reports", { targetType: "cover", targetId: cover.id, reason: "스팸" });
    await (await asDemo("demoadmin")).post(`/api/admin/reports/${r.id}`, { action: "takedown", reason: "검사: 게시중단 결정" });
    expect([403, 404]).toContain((await other.api.ctx.post(`/api/reports/${r.id}/appeal`, { data: { text: "내 커버가 아니지만 소명" }, headers: h })).status());
    await singer.api.post(`/api/reports/${r.id}/appeal`, { text: "직접 부른 영상이에요. 다시 확인해 주세요." });
    // 남의 곡 증명서 신청 불가
    expect([403, 404]).toContain((await other.api.ctx.post("/api/me/proofs", { data: { songId: pub.id }, headers: h })).status());
  });

  test("운영자 API는 비로그인 401, 일반 회원 403, 운영자만 200", async () => {
    const anon = await client();
    const user = await newUser();
    const admin = await asDemo("demoadmin");
    for (const p of ["/api/admin/overview", "/api/admin/users", "/api/admin/songs", "/api/admin/reports", "/api/admin/logs", "/api/admin/covers", "/api/admin/challenges"]) {
      expect((await anon.ctx.get(p)).status(), p).toBe(401);
      expect((await user.api.ctx.get(p)).status(), p).toBe(403);
      expect((await admin.ctx.get(p)).status(), p).toBe(200);
    }
    expect((await user.api.ctx.post("/api/admin/songs/s1012/rights", { data: { to: "confirmed" }, headers: { "x-csrf-token": user.api.csrf } })).status()).toBe(403);
  });

  test("운영자가 이용을 정지하면 기존 세션이 끊기고 다시 로그인할 수 없다, 해제하면 다시 된다(모두 기록)", async () => {
    const u = await newUser();
    const admin = await asDemo("demoadmin");
    await admin.post(`/api/admin/users/${u.id}`, { status: "SUSPENDED", reason: "검사용 정지" }, "PATCH");
    expect((await u.api.ctx.get("/api/me")).status()).toBe(401);
    const c = await client();
    const login = await c.ctx.post("/api/auth/login", { data: { email: u.email, password: u.password }, headers: { "x-csrf-token": c.csrf } });
    expect(login.status()).toBe(403);
    await admin.post(`/api/admin/users/${u.id}`, { status: "ACTIVE", reason: "검사 해제" }, "PATCH");
    expect((await c.ctx.post("/api/auth/login", { data: { email: u.email, password: u.password }, headers: { "x-csrf-token": c.csrf } })).status()).toBe(200);
    const logs = await admin.get<{ logs: { action: string }[] }>(`/api/admin/logs?targetId=${u.id}`);
    expect(logs.logs.length).toBeGreaterThanOrEqual(2);
    // 운영자는 자기 자신을 바꿀 수 없다
    const me = await admin.get<{ user: { id: string } }>("/api/auth/me");
    expect((await admin.ctx.patch(`/api/admin/users/${me.user.id}`, { data: { status: "SUSPENDED", reason: "x" }, headers: { "x-csrf-token": admin.csrf } })).status()).toBeGreaterThanOrEqual(400);
  });
});

test.describe("업로드 검증", () => {
  test("확장자만 바꾼 파일·영상·허용하지 않는 확장자는 400, 크기 초과는 413, 경로 조작 파일명은 무시된다", async () => {
    const u = await newUser();
    const mr = () => ({ name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1002) });
    const base = { title: "검사", genre: "발라드", lyrics: "가사", origin: "original", licenseNote: "직접", rightsAgree: "true", mr: mr() };
    const up = (audio: { name: string; mimeType: string; buffer: Buffer }) => u.api.ctx.post("/api/songs", { multipart: { ...base, audio }, headers: { "x-csrf-token": u.api.csrf } });
    expect((await up({ name: "fake.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("<html><script>alert(1)</script></html>") })).status()).toBe(400);
    expect((await up({ name: "song.exe", mimeType: "application/octet-stream", buffer: uniqueMp3() })).status()).toBe(400);
    expect((await up({ name: "song.mp3", mimeType: "text/html", buffer: uniqueMp3() })).status()).toBe(400);
    const big = await up({ name: "big.mp3", mimeType: "audio/mpeg", buffer: Buffer.alloc(61 * 1024 * 1024 + 1024, 1) });
    expect(big.status()).toBe(413);
    // MR도 같은 검사를 거친다(MR 필수, D-53)
    const fakeMr = await u.api.ctx.post("/api/songs", { multipart: { ...base, mr: { name: "mr.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("<html>not audio</html>") }, audio: { name: "a.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3() } }, headers: { "x-csrf-token": u.api.csrf } });
    expect(fakeMr.status()).toBe(400);
    // 권리 동의 없이 등록 불가
    const noAgree = await u.api.ctx.post("/api/songs", { multipart: { ...base, rightsAgree: "false", audio: { name: "a.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3() } }, headers: { "x-csrf-token": u.api.csrf } });
    expect(noAgree.status()).toBe(400);

    const ok = await up({ name: "../../../../tmp/evil.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3() });
    expect(ok.status()).toBe(201);
    // 저장소 안의 모든 파일은 서버가 정한 이름(종류/2자리/UUID.확장자)뿐이다. 다른 테스트도 동시에 올리므로 전체 형식으로 확인한다
    const files = listFiles(path.join(process.cwd(), testEnv().STORAGE_LOCAL_DIR));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f).toMatch(/^(audio|mr)\/[0-9a-f]{2}\/[0-9a-f-]{36}\.(mp3|wav|m4a|flac|ogg)(\.\d+\.tmp)?$/); // .tmp: 다른 테스트가 쓰는 중인 파일(원자적 저장)
    expect(statSync("/tmp/evil.mp3", { throwIfNoEntry: false })).toBeUndefined();
  });

  test("같은 파일을 다시 올리면 등록은 받되 동일 해시 경고와 운영자 검토 보고가 생긴다(권리 판정 아님)", async () => {
    const a = await newUser();
    const b = await newUser();
    const mp3 = uniqueMp3();
    const first = await uploadSong(a, { mp3 });
    const second = await uploadSong(b, { mp3 }) as unknown as { id: string; duplicateWarning?: unknown; integrity: { sha256: string } };
    expect(second.integrity.sha256).toBe(first.integrity.sha256);
    expect(second.duplicateWarning).toBeTruthy();
    const check = await b.api.get<{ duplicate: boolean; title: string | null }>(`/api/songs/hash-check?sha256=${first.integrity.sha256}`);
    expect(check).toEqual({ duplicate: true, title: null }); // 비공개 곡 제목은 알려 주지 않는다
    const reports = await (await asDemo("demoadmin")).get<{ origin: string; target: { id: string } }[]>("/api/admin/reports");
    expect(reports.some((r) => r.origin === "system" && r.target.id === second.id)).toBe(true);
  });
});

test.describe("입력 처리", () => {
  test("SQL 인젝션 문자열은 그냥 검색어로 취급되고, 번호 앞자리·장르로 찾을 수 있다", async () => {
    const c = await client();
    const inj = await c.get<{ songs: unknown[] }>(`/api/songs?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(inj.songs).toHaveLength(0);
    const inj2 = await c.get<{ songs: unknown[] }>(`/api/songs?q=${encodeURIComponent("%'; DROP TABLE \"Song\"; --")}`);
    expect(inj2.songs).toHaveLength(0);
    const byNum = await c.get<{ songs: { number: number }[] }>("/api/songs?q=100");
    expect(byNum.songs.map((s) => s.number)).toEqual(expect.arrayContaining([1001, 1005]));
    const byGenre = await c.get<{ songs: { genre: string }[] }>(`/api/songs?genre=${encodeURIComponent("트로트")}`);
    expect(byGenre.songs.length).toBeGreaterThan(0);
    expect(byGenre.songs.every((s) => s.genre === "트로트")).toBe(true);
    expect((await c.ctx.get(`/api/songs?genre=${encodeURIComponent("없는장르")}`)).status()).toBe(400);
    expect((await c.ctx.get(`/api/songs?q=${"가".repeat(61)}`)).status()).toBe(400);
  });

  test("JSON이 아니거나 너무 큰 본문은 거부한다", async () => {
    const u = await newUser();
    const h = { "x-csrf-token": u.api.csrf };
    expect((await u.api.ctx.post("/api/reports", { data: "not json", headers: { ...h, "content-type": "text/plain" } })).status()).toBe(415);
    const huge = await u.api.ctx.post("/api/reports", { data: { targetType: "song", targetId: "s1001", reason: "기타", detail: "x".repeat(70 * 1024) }, headers: h });
    expect(huge.status()).toBe(413);
  });

  test("커버 주소: 내부·비허용 주소 400, 같은 영상(다른 형식 주소)은 한 번만", async () => {
    const owner = await newUser();
    const song = await publicSong(owner);
    const s = await newUser();
    const h = { "x-csrf-token": s.api.csrf };
    for (const url of ["https://169.254.169.254/latest/meta-data", "http://youtu.be/AbCdEfGhIj1", "https://evil.example.com/v/1", "file:///etc/passwd"]) {
      expect((await s.api.ctx.post("/api/covers", { data: { songId: song.id, url, agree: true }, headers: h })).status(), url).toBe(400);
    }
    const id = randomBytes(8).toString("base64url");
    expect((await s.api.ctx.post("/api/covers", { data: { songId: song.id, url: `https://youtu.be/${id}`, agree: true }, headers: h })).status()).toBe(201);
    expect((await s.api.ctx.post("/api/covers", { data: { songId: song.id, url: `https://www.youtube.com/watch?v=${id}&t=3`, agree: true }, headers: h })).status()).toBe(409);
    // 커버를 받지 않는 곡
    const closed = await publicSong(owner, { coverOpen: false });
    expect((await s.api.ctx.post("/api/covers", { data: { songId: closed.id, url: youtubeUrl(), agree: true }, headers: h })).status()).toBe(409);
  });
});

test.describe("음원 제공", () => {
  test("Range 요청은 206, 잘못된 범위는 416, 내용 추측 금지 헤더", async () => {
    const c = await client();
    const media = (await c.get<{ songs: { audioUrl: string }[] }>("/api/songs/s1005")).songs[0].audioUrl;
    const full = await c.ctx.get(media);
    expect(full.status()).toBe(200);
    expect(full.headers()["x-content-type-options"]).toBe("nosniff");
    expect(full.headers()["content-type"]).toBe("audio/mpeg");
    const part = await c.ctx.get(media, { headers: { range: "bytes=0-99" } });
    expect(part.status()).toBe(206);
    expect(part.headers()["content-range"]).toMatch(/^bytes 0-99\/\d+$/);
    expect((await part.body()).length).toBe(100);
    expect((await c.ctx.get(media, { headers: { range: "bytes=999999999-" } })).status()).toBe(416);
    expect((await c.ctx.get("/api/media/..%2F..%2Fetc%2Fpasswd")).status()).toBeGreaterThanOrEqual(400);
  });
});

test.describe("감사 로그·운영 기록", () => {
  test("감사 로그는 DB에서도 수정·삭제할 수 없다", async () => {
    const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await db.connect();
    try {
      const { rows } = await db.query(`SELECT "id" FROM "AuditLog" LIMIT 1`);
      await expect(db.query(`UPDATE "AuditLog" SET "reason" = 'tampered' WHERE "id" = $1`, [rows[0].id])).rejects.toThrow(/append-only/);
      await expect(db.query(`DELETE FROM "AuditLog" WHERE "id" = $1`, [rows[0].id])).rejects.toThrow(/append-only/);
    } finally {
      await db.end();
    }
  });

  test("권리 처리·신고 처리·게시 숨김은 행위자·이전·이후 상태·사유와 함께 남는다", async () => {
    const owner = await newUser();
    const song = await uploadSong(owner);
    const admin = await asDemo("demoadmin");
    await admin.post(`/api/admin/songs/${song.id}/rights`, { to: "rejected", reason: "플랜 확인 필요" });
    await admin.post(`/api/admin/songs/${song.id}/rights`, { to: "confirmed", reason: "", mrId: mrIdOf(song) });
    await admin.post(`/api/admin/songs/${song.id}/moderation`, { to: "taken-down", reason: "운영 정책 위반 검사" });
    const { logs } = await admin.get<{ logs: { action: string; from: string | null; to: string | null; reason: string; actor: string; actorRole: string }[] }>(`/api/admin/logs?targetId=${song.id}`);
    const actions = logs.map((l) => `${l.action}:${l.from ?? ""}>${l.to ?? ""}`);
    expect(actions).toEqual(expect.arrayContaining(["rights.submit:>pending", "rights.reject:pending>rejected", "rights.confirm:rejected>confirmed", "song.moderate:active>taken-down"]));
    expect(logs.find((l) => l.action === "rights.reject")?.reason).toBe("플랜 확인 필요");
    expect(logs.find((l) => l.action === "song.moderate")?.reason).toBe("운영 정책 위반 검사");
    expect(logs.every((l) => l.actor.length > 0)).toBe(true);
    // 보완 요청은 사유 필수
    const s2 = await uploadSong(owner);
    expect((await admin.ctx.post(`/api/admin/songs/${s2.id}/rights`, { data: { to: "rejected", reason: "" }, headers: { "x-csrf-token": admin.csrf } })).status()).toBe(400);
  });

  test("통계: 운영자 개요 숫자가 실제 데이터와 맞는다", async () => {
    const admin = await asDemo("demoadmin");
    // 다른 검사가 동시에 곡을 올리거나 내리므로, 측정 전후 DB 공개 곡 수가 같은 구간에서만 비교한다(측정 구간 확인이며 실패를 숨기지 않는다:
    // 구간 안에서 값이 다르면 그대로 실패한다)
    const publicCount = async () =>
      (await dbQuery<{ n: number }>(`SELECT count(*)::int AS n FROM "Song" WHERE "rightsStatus" = 'confirmed' AND "moderationStatus" = 'active'`))[0].n;
    let compared = false;
    for (let i = 0; i < 10 && !compared; i++) {
      const before = await publicCount();
      const o = await admin.get<{ users: { total: number }; songs: { total: number; public: number } }>("/api/admin/overview");
      const cat = await (await client()).get<{ songs: unknown[] }>("/api/catalog");
      if ((await publicCount()) !== before) continue;
      expect(o.songs.public).toBe(before);
      expect(cat.songs.length).toBe(Math.min(before, 1000));
      expect(o.users.total).toBeGreaterThanOrEqual(9);
      compared = true;
    }
    expect(compared, "공개 곡 수가 계속 바뀌어 비교 구간을 얻지 못함").toBe(true);
  });
});

test.describe("증명서·보상 정책", () => {
  test("증명서는 TEST로만, 곡당 하나, 결제·외부 타임스탬프 정보가 없다", async () => {
    const owner = await newUser();
    const song = await uploadSong(owner);
    const p = await owner.api.post<Record<string, unknown>>("/api/me/proofs", { songId: song.id });
    expect(p.isTest ?? true).toBe(true);
    expect(p.sha256).toBe(song.integrity.sha256);
    expect(JSON.stringify(p)).not.toMatch(/payment|price|tsa|timestampToken/i);
    expect((await owner.api.ctx.post("/api/me/proofs", { data: { songId: song.id }, headers: { "x-csrf-token": owner.api.csrf } })).status()).toBe(409);
  });

  test("보상은 '창작자 제안'과 당사자 확인 표시뿐: 선정 완료 전에는 확인할 수 없고, 금액 처리 필드가 없다", async () => {
    const owner = await newUser();
    const song = await publicSong(owner);
    const ch = await newChallenge(owner, song.id, { reward: "커피 쿠폰(창작자가 직접)" });
    expect((await owner.api.ctx.post(`/api/challenges/${ch.id}/reward-confirm`, { data: { value: true }, headers: { "x-csrf-token": owner.api.csrf } })).status()).toBe(409);
    const s = await newUser();
    const cover = await addCover(s, song.id, ch.id);
    await owner.api.post(`/api/challenges/${ch.id}/transition`, { to: "closed" });
    await owner.api.post(`/api/challenges/${ch.id}/transition`, { to: "selected", selectedCoverIds: [cover.id] });
    const done = await owner.api.post<Record<string, unknown>>(`/api/challenges/${ch.id}/reward-confirm`, { value: true });
    expect(done.rewardConfirmedByParties).toBe(true);
    expect(JSON.stringify(done)).not.toMatch(/amount|escrow|payout|settle|fee|commission/i);
  });
});

test.describe("데이터 유지", () => {
  test("시연 계정 로그인과 데이터가 DB에 있다(새로 만든 데이터도 다른 세션에서 보인다)", async () => {
    const c = await client();
    const login = await c.ctx.post("/api/auth/login", { data: { email: demoEmail("haruum"), password: process.env.SINGIT_DEMO_PASSWORD }, headers: { "x-csrf-token": c.csrf } });
    expect(login.status()).toBe(200);
    const owner = await newUser();
    const song = await publicSong(owner, { title: `유지 검사 ${Date.now()}` });
    const other = await client();
    const found = await other.get<{ songs: { id: string }[] }>(`/api/songs?q=${encodeURIComponent(song.title)}`);
    expect(found.songs.map((s) => s.id)).toContain(song.id);
  });
});

function listFiles(root: string, rel = ""): string[] {
  let out: string[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(path.join(root, rel));
  } catch {
    return out;
  }
  for (const n of names) {
    const r = rel ? `${rel}/${n}` : n;
    if (statSync(path.join(root, r)).isDirectory()) out = out.concat(listFiles(root, r));
    else out.push(r);
  }
  return out;
}

test.describe("보안 헤더·상태 확인", () => {
  test("모든 화면에 CSP·클릭재킹 방지·nosniff 헤더, API는 캐시하지 않는다", async () => {
    const ctx = await raw();
    const page = await ctx.get("/");
    const h = page.headers();
    expect(h["content-security-policy"]).toContain("default-src 'self'");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    const api = await ctx.get("/api/catalog");
    expect(api.headers()["cache-control"]).toContain("no-store");
    expect(api.headers()["x-request-id"]).toBeTruthy();
  });

  test("상태 확인은 DB 연결과 제공 중인 빌드 ID를 알려 준다(재검수 R01)", async () => {
    const c = await client();
    const health = await c.get<{ status: string; database: string; buildId: string | null }>("/api/health");
    expect(health).toMatchObject({ status: "ok", database: "ok", storage: "ok" });
    expect(health.buildId).toBeTruthy();
    if (!process.env.E2E_BASE_URL) {
      const dist = process.env.SINGIT_DIST_DIR || ".next";
      expect(health.buildId).toBe(readFileSync(path.join(process.cwd(), dist, "BUILD_ID"), "utf8").trim());
    }
  });
});
