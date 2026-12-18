import { expect, test } from "@playwright/test";
import { addCover, AGREE, asDemo, client, mrIdOf, newChallenge, newUser, publicSong, uploadSong, youtubeUrl, type Client } from "../support/api";
import { dbQuery } from "../support/db";

/** 여러 기능을 잇는 흐름과 동시 요청. 화면 없이 실제 서버·DB·저장소로 확인한다 */
const raw = (c: Client, p: string, data: unknown, method = "POST") => c.ctx.fetch(p, { method, data, headers: { "x-csrf-token": c.csrf } });
const statuses = async (rs: Promise<{ status(): number }>[]) => (await Promise.all(rs)).map((r) => r.status()).sort();

test("전체 흐름: 등록 → 권리 확인 → 커버 → 챌린지 선정 → 신고·게시중단 → 소명 → 복구, 감사 로그가 순서대로 남는다", async () => {
  const creator = await newUser("창작");
  const singer = await newUser("가창");
  const admin = await asDemo("demoadmin");
  const anon = await client();

  const song = await uploadSong(creator, { mr: true });
  expect((await anon.ctx.get(`/api/songs/${song.id}`)).status()).toBe(404);
  await admin.post(`/api/admin/songs/${song.id}/rights`, { to: "confirmed", reason: "", mrId: mrIdOf(song) });
  const seen = await anon.get<{ songs: { audioUrl: string }[] }>(`/api/songs/${song.id}`);
  const audioUrl = seen.songs[0].audioUrl;
  expect((await anon.ctx.get(audioUrl)).status()).toBe(200);

  const ch = await newChallenge(creator, song.id);
  const cover = await addCover(singer, song.id, ch.id);
  await creator.api.post(`/api/challenges/${ch.id}/transition`, { to: "closed" });
  await creator.api.post(`/api/challenges/${ch.id}/transition`, { to: "selected", selectedCoverIds: [cover.id] });

  await singer.api.post("/api/reports", { targetType: "song", targetId: song.id, reason: "권리 침해", detail: "통합 검사 신고" });
  const [{ id: reportId }] = await dbQuery<{ id: string }>(`SELECT "id" FROM "Report" WHERE "songId" = $1 AND "reporterId" = $2`, [song.id, singer.id]);
  await admin.post(`/api/admin/reports/${reportId}`, { action: "review", reason: "" });
  await admin.post(`/api/admin/reports/${reportId}`, { action: "takedown", reason: "통합 검사 중단" });
  expect((await anon.ctx.get(`/api/songs/${song.id}`)).status()).toBe(404);
  expect((await anon.ctx.get(audioUrl)).status()).toBe(404); // 주소를 알고 있어도 음원이 막힌다
  await creator.api.post(`/api/reports/${reportId}/appeal`, { text: "통합 검사 소명입니다" });
  await admin.post(`/api/admin/reports/${reportId}`, { action: "restore", reason: "통합 검사 복구" });
  expect((await anon.ctx.get(audioUrl)).status()).toBe(200);

  const logs = await dbQuery<{ toState: string }>(`SELECT "toState" FROM "AuditLog" WHERE "targetId" = $1 ORDER BY "at"`, [reportId]);
  expect(logs.map((l) => l.toState)).toEqual(["received", "reviewing", "taken-down", "appealed", "restored"]);
});

test("동시 등록: 곡 번호가 겹치지 않고 모두 저장된다", async () => {
  const u = await newUser("동시");
  const songs = await Promise.all(Array.from({ length: 6 }, () => uploadSong(u)));
  expect(new Set(songs.map((s) => s.number)).size).toBe(6);
});

test("동시 요청: 같은 이메일 가입·같은 영상 등록은 하나만 성공하고 나머지는 409(500 없음)", async () => {
  const id = `race${Date.now().toString(36)}`;
  const anons = await Promise.all(Array.from({ length: 5 }, () => client()));
  expect(await statuses(anons.map((c, i) => raw(c, "/api/auth/register", { email: `${id}@example.test`, password: "Long-enough-9x", handle: `${id}${i}`, name: "경쟁", ...AGREE })))).toEqual([201, 409, 409, 409, 409]);

  const song = await publicSong(await newUser("창작"));
  const singers = await Promise.all([newUser("가"), newUser("나"), newUser("다")]);
  const url = youtubeUrl();
  expect(await statuses(singers.map((s) => raw(s.api, "/api/covers", { songId: song.id, url, note: "", challengeId: null, agree: true })))).toEqual([201, 409, 409]);
});

test("동시 요청: 챌린지 선정과 취소는 하나만 이기고, 상태와 선정작이 서로 맞는다", async () => {
  const owner = await newUser("개최");
  const song = await publicSong(owner);
  const singer = await newUser("가창");
  for (let i = 0; i < 4; i++) {
    const ch = await newChallenge(owner, song.id);
    const cover = await addCover(singer, song.id, ch.id);
    await owner.api.post(`/api/challenges/${ch.id}/transition`, { to: "closed" });
    const res = await statuses([
      raw(owner.api, `/api/challenges/${ch.id}/transition`, { to: "selected", selectedCoverIds: [cover.id] }),
      raw(owner.api, `/api/challenges/${ch.id}/transition`, { to: "cancelled", reason: "동시 검사" }),
    ]);
    expect(res.filter((s) => s < 300)).toHaveLength(1);
    expect(res.filter((s) => s >= 500)).toEqual([]);
    const [row] = await dbQuery<{ status: string; selected: boolean }>(`SELECT c."status", v."selected" FROM "Challenge" c JOIN "Cover" v ON v."challengeId" = c."id" WHERE c."id" = $1`, [ch.id]);
    expect(row.selected).toBe(row.status === "selected");
  }
});

test("동시 예약 저장(여러 탭): 500 없이 보낸 목록 중 하나가 온전히 남는다", async () => {
  const u = await newUser("여러탭");
  const lists = [["s1005", "s1007"], ["s1008"], ["s1009", "s1005", "s1001"], ["s1007", "s1008"]];
  for (let i = 0; i < 5; i++) {
    expect(await statuses(lists.map((songIds) => raw(u.api, "/api/me/queue", { songIds }, "PUT")))).toEqual([200, 200, 200, 200]);
    expect(lists).toContainEqual((await u.api.get<{ songIds: string[] }>("/api/me/queue")).songIds);
  }
});

test("만료된 세션은 로그인 때 정리된다", async () => {
  const old = await newUser("만료");
  await dbQuery(`UPDATE "Session" SET "expiresAt" = now() AT TIME ZONE 'utc' - interval '1 day' WHERE "userId" = $1`, [old.id]);
  await newUser("새로그인");
  expect(await dbQuery(`SELECT 1 FROM "Session" WHERE "userId" = $1`, [old.id])).toEqual([]);
});
