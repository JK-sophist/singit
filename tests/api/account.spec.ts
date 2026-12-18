import { expect, test } from "@playwright/test";
import { addCover, AGREE, asDemo, BASE, client, mrIdOf, newChallenge, newUser, publicSong, uploadSong, type TestUser } from "../support/api";
import { dbQuery } from "../support/db";
import { mailsTo, resetLink } from "../support/mail";

type Api = TestUser["api"];
const send = (a: Api, p: string, data: unknown, method = "POST") => a.ctx.fetch(p, { method, data: data as object, headers: { "x-csrf-token": a.csrf } });
const withdraw = (u: TestUser, body: unknown = { password: u.password, confirm: true }) => send(u.api, "/api/me/withdraw", body);
const requestReset = async (email: string) => send(await client(), "/api/auth/password-reset/request", { email });
const tokenOf = (link: string) => link.split("#token=")[1];
const confirm = async (token: string, password: string) => send(await client(), "/api/auth/password-reset/confirm", { token, password });
const login = async (email: string, password: string) => send(await client(), "/api/auth/login", { email, password });

test.describe("회원 탈퇴(D-46)", () => {
  test("이름·개인정보는 지우고, 곡은 비공개, 커버와 처리 이력은 이름을 가려 남긴다", async () => {
    const u = await newUser("떠날사람");
    const other = await newUser("남는사람");
    const admin = await asDemo("demoadmin");
    const song = await publicSong(u);
    const pending = await uploadSong(u);
    const ch = await newChallenge(u, song.id);
    await addCover(other, song.id, ch.id);
    const otherSong = await publicSong(other);
    const cover = await addCover(u, otherSong.id);
    // 커버를 등록한 뒤 이름을 바꿔도 남의 알림에 옛 이름이 남으면 안 된다
    await u.api.post("/api/me/profile", { name: "새이름", bio: "소개글" }, "PATCH");
    await u.api.post("/api/me/queue", { songIds: [otherSong.id] }, "PUT");
    const { audioUrl } = (await u.api.get<{ songs: { audioUrl: string }[] }>(`/api/songs/${song.id}`)).songs[0];

    expect((await withdraw(u)).status()).toBe(200);

    // 로그인·세션
    expect((await u.api.get<{ user: unknown }>("/api/auth/me")).user).toBeNull();
    // DB에 개인정보가 남지 않는다
    const [row] = await dbQuery<Record<string, unknown>>(`SELECT * FROM "User" WHERE id = $1`, [u.id]);
    expect(row).toMatchObject({ status: "WITHDRAWN", name: "탈퇴한 회원", bio: "", passwordHash: null });
    expect(JSON.stringify(row)).not.toContain(u.handle);
    for (const t of ["Session", "QueueItem", "Notification", "PasswordReset"]) {
      expect(await dbQuery(`SELECT 1 FROM "${t}" WHERE "userId" = $1`, [u.id]), t).toEqual([]);
    }
    expect(await dbQuery(`SELECT 1 FROM "RateLimitBucket" WHERE key LIKE '%' || $1 || '%'`, [u.email])).toEqual([]);
    expect((await login(u.email, u.password)).status()).toBe(401);

    // 곡·음원·챌린지는 누구에게도 공개되지 않는다
    const anon = await client();
    for (const p of [`/api/songs/${song.id}`, `/api/songs/${pending.id}`, audioUrl, `/api/challenges/${ch.id}`, `/api/users/${u.handle}`]) {
      expect((await anon.ctx.get(p)).status(), p).toBe(404);
    }
    expect(await dbQuery(`SELECT status FROM "Challenge" WHERE id = $1`, [ch.id])).toEqual([{ status: "cancelled" }]);

    // 커버는 이름을 가린 채 남는다
    const bundle = await anon.get<{ covers: { id: string }[]; users: { id: string; name: string; withdrawn?: boolean }[] }>(`/api/songs/${otherSong.id}`);
    expect(bundle.covers.map((c) => c.id)).toContain(cover.id);
    expect(bundle.users.find((x) => x.id === u.id)).toMatchObject({ name: "탈퇴한 회원", withdrawn: true });

    // 남은 회원: 알림의 이름도 가려지고, 챌린지 취소를 안내받는다
    const notices = JSON.stringify(await other.api.get("/api/me/notifications"));
    expect(notices).not.toContain(u.name);
    expect(notices).toContain("탈퇴한 회원이 '");
    expect(notices).toContain("창작자 탈퇴로 취소");

    // 처리 이력은 남되 화면에는 가린 이름으로 나온다
    const logs = await admin.get<{ logs: { actor: string; action: string }[] }>(`/api/admin/logs?targetType=song&targetId=${song.id}`);
    expect(logs.logs.map((l) => l.action)).toEqual(expect.arrayContaining(["rights.submit", "rights.confirm", "song.moderate"]));
    expect(JSON.stringify(logs)).not.toContain(u.name);
    const mine = await admin.get<{ logs: { action: string }[] }>(`/api/admin/logs?targetType=user&targetId=${u.id}`);
    expect(mine.logs.map((l) => l.action)).toContain("user.withdraw");

    // 같은 이메일·아이디로 새로 가입할 수 있고, 옛 자료와 이어지지 않는다
    const fresh = await client();
    const again = await send(fresh, "/api/auth/register", { email: u.email, password: u.password, handle: u.handle, name: "다시", ...AGREE });
    expect(again.status()).toBe(201);
    expect((await fresh.get<{ songs: unknown[]; covers: unknown[] }>("/api/me"))).toMatchObject({ songs: [], covers: [] });
  });

  test("운영자가 숨김을 풀거나 소명을 받아들이거나 권리를 확인해도 탈퇴한 창작자의 곡은 공개되지 않는다", async () => {
    const u = await newUser("탈퇴");
    const reporter = await newUser("신고");
    const admin = await asDemo("demoadmin");
    const hidden = await publicSong(u);
    const reported = await publicSong(u);
    const pending = await uploadSong(u);
    await admin.post(`/api/admin/songs/${hidden.id}/moderation`, { to: "taken-down", reason: "검사" });
    const r = await reporter.api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: reported.id, reason: "기타", detail: "" });
    await admin.post(`/api/admin/reports/${r.id}`, { action: "takedown", reason: "검사" });
    await u.api.post(`/api/reports/${r.id}/appeal`, { text: "소명합니다" });
    expect((await withdraw(u)).status()).toBe(200);

    const a = await admin.post<{ moderation: { isPublic: boolean; blockers: string[] } }>(`/api/admin/songs/${hidden.id}/moderation`, { to: "active", reason: "검사 해제" });
    expect(a.moderation).toEqual({ isPublic: false, blockers: ["창작자 탈퇴"] });
    const b = await admin.post<{ target: { isPublic: boolean } }>(`/api/admin/reports/${r.id}`, { action: "restore", reason: "소명 수용" });
    expect(b.target.isPublic).toBe(false);
    expect((await send(admin, `/api/admin/songs/${pending.id}/rights`, { to: "confirmed", reason: "", mrId: mrIdOf(pending) })).status()).toBe(409);
    const anon = await client();
    for (const s of [hidden, reported, pending]) expect((await anon.ctx.get(`/api/songs/${s.id}`)).status()).toBe(404);
    // 탈퇴한 계정은 되살릴 수 없고, 새 알림도 쌓이지 않는다
    expect((await send(admin, `/api/admin/users/${u.id}`, { status: "ACTIVE", reason: "되살리기" }, "PATCH")).status()).toBe(409);
    expect(await dbQuery(`SELECT 1 FROM "Notification" WHERE "userId" = $1`, [u.id])).toEqual([]);
  });

  test("비밀번호가 틀리거나 동의하지 않으면 아무것도 바뀌지 않고, 운영자·시연 계정은 거부한다", async () => {
    const u = await newUser("실수");
    expect((await withdraw(u, { password: "wrong-password-1", confirm: true })).status()).toBe(400);
    expect((await withdraw(u, { password: u.password, confirm: "true" })).status()).toBe(400);
    expect((await withdraw(u, { password: u.password })).status()).toBe(400);
    expect((await u.api.get<{ user: { name: string } }>("/api/auth/me")).user.name).toBe(u.name);
    for (const h of ["demoadmin", "haruum"] as const) {
      expect((await send(await asDemo(h), "/api/me/withdraw", { password: "x", confirm: true })).status(), h).toBe(409);
    }
  });

  test("탈퇴 요청이 겹쳐도 한 번만 처리된다", async () => {
    const u = await newUser("겹침");
    const codes = (await Promise.all([withdraw(u), withdraw(u), withdraw(u)])).map((r) => r.status());
    expect(codes.filter((c) => c === 200)).toHaveLength(1);
    expect(codes.every((c) => c < 500)).toBe(true);
    expect(await dbQuery(`SELECT 1 FROM "AuditLog" WHERE action = 'user.withdraw' AND "targetId" = $1`, [u.id])).toHaveLength(1);
  });
});

test.describe("비밀번호 재설정(D-47)", () => {
  const NEW = "Brand-new-secret-77";

  test("메일 링크로 바꾸면 옛 비밀번호·모든 세션·링크가 무효가 된다", async () => {
    const u = await newUser("재설정");
    expect((await requestReset(u.email)).status()).toBe(200);
    const link = await resetLink(u.email);
    expect(link.startsWith(`${BASE()}/password-reset#token=`)).toBe(true);
    const [row] = await dbQuery<{ tokenHash: string }>(`SELECT "tokenHash" FROM "PasswordReset" WHERE "userId" = $1`, [u.id]);
    expect(row.tokenHash).not.toContain(tokenOf(link));

    const bad = await confirm(tokenOf(link), `x-${u.handle}-x`);
    expect(bad.status()).toBe(400); // 아이디가 든 비밀번호. 링크는 아직 쓸 수 있다
    const codes = (await Promise.all([confirm(tokenOf(link), NEW), confirm(tokenOf(link), NEW)])).map((r) => r.status()).sort();
    expect(codes).toEqual([200, 400]);
    expect((await confirm(tokenOf(link), NEW)).status()).toBe(400);
    expect((await u.api.get<{ user: unknown }>("/api/auth/me")).user).toBeNull();
    expect((await login(u.email, u.password)).status()).toBe(401);
    expect((await login(u.email, NEW)).status()).toBe(200);
    await expect.poll(() => mailsTo(u.email).some((m) => m.includes("비밀번호가 바뀌었고"))).toBe(true);
  });

  test("가입하지 않은 주소·시연 계정도 같은 응답을 받지만 메일은 가지 않는다", async () => {
    const u = await newUser("비교");
    const ghost = `ghost_${Date.now()}@example.test`;
    const bodies = [];
    for (const e of [ghost, "haruum@demo.singit.local", u.email]) {
      const r = await requestReset(e);
      bodies.push([r.status(), await r.text()]);
    }
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    await resetLink(u.email); // 마지막 요청이 도착했으면 앞의 요청도 처리됐다
    expect(mailsTo(ghost)).toEqual([]);
    expect(mailsTo("haruum@demo.singit.local")).toEqual([]);
  });

  test("새 링크를 요청하면 앞 링크는 못 쓰고, 30분이 지난 링크와 정지된 계정도 거부한다", async () => {
    const u = await newUser("만료");
    await requestReset(u.email);
    const first = await resetLink(u.email);
    await requestReset(u.email);
    const second = await resetLink(u.email, 2);
    expect((await confirm(tokenOf(first), NEW)).status()).toBe(400);
    await dbQuery(`UPDATE "User" SET status = 'SUSPENDED' WHERE id = $1`, [u.id]);
    expect((await confirm(tokenOf(second), NEW)).status()).toBe(400);
    await dbQuery(`UPDATE "User" SET status = 'ACTIVE' WHERE id = $1`, [u.id]);
    const [{ mins }] = await dbQuery<{ mins: string }>(`SELECT extract(epoch FROM "expiresAt" - "createdAt") / 60 AS mins FROM "PasswordReset" WHERE "userId" = $1`, [u.id]);
    expect(Math.round(Number(mins))).toBe(30);
    await dbQuery(`UPDATE "PasswordReset" SET "expiresAt" = "createdAt" - interval '1 second' WHERE "userId" = $1`, [u.id]);
    expect((await confirm(tokenOf(second), NEW)).status()).toBe(400);
    expect((await login(u.email, u.password)).status()).toBe(200);
  });

  test("링크 주소는 요청의 Host 헤더로 바꿀 수 없다", async () => {
    const u = await newUser("위조");
    const c = await client();
    const r = await c.ctx.post("/api/auth/password-reset/request", { data: { email: u.email }, headers: { "x-csrf-token": c.csrf, "x-forwarded-host": "evil.example", origin: "http://evil.example" } });
    expect(r.status()).toBe(200);
    expect(await resetLink(u.email)).not.toContain("evil");
  });
});
