/**
 * MR 필수·권리 확인 후 영구 고정(D-53) — 서버 API 기준. 각 테스트는 자기 회원·곡을 새로 만든다.
 */
import { expect, test } from "@playwright/test";
import { asDemo, mrIdOf, newUser, publicSong, uniqueMp3, uploadSong, type TestUser } from "../support/api";
import { dbQuery } from "../support/db";

type Body = { ok: boolean; data?: { mrUrl: string | null; rightsStatus: string; mrLocked?: boolean }; error?: { code: string; fields?: Record<string, string> } };

async function postMr(owner: TestUser, songId: string, tone = 1005) {
  const res = await owner.api.ctx.post(`/api/songs/${songId}/mr`, {
    multipart: { mr: { name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(tone) } },
    headers: { "x-csrf-token": owner.api.csrf },
  });
  return { status: res.status(), body: (await res.json()) as Body };
}

async function admin(path: string, data: Record<string, unknown>) {
  const a = await asDemo("demoadmin");
  const res = await a.ctx.post(path, { data, headers: { "x-csrf-token": a.csrf } });
  return { status: res.status(), body: (await res.json()) as Body };
}
const review = (songId: string, data: Record<string, unknown>) => admin(`/api/admin/songs/${songId}/rights`, data);

async function row(id: string) {
  const [r] = await dbQuery<{ mrId: string | null; rightsStatus: string; mrLocked: boolean }>(
    `SELECT "mrId", "rightsStatus", "mrLockedAt" IS NOT NULL AS "mrLocked" FROM "Song" WHERE id = $1`,
    [id],
  );
  return r;
}

test("곡 등록: MR 없이 보내면 400, MR 필드 오류", async () => {
  const owner = await newUser("창작");
  await expect(uploadSong(owner, { mr: false })).rejects.toThrow(/400.*MR 파일을 고르세요/);
});

test("권리 확인 전: MR을 바꿀 수 있고, 이전 파일은 남고 기록에 이전·새 파일 ID가 남는다", async () => {
  const owner = await newUser("창작");
  const song = await uploadSong(owner);
  const before = mrIdOf(song)!;
  const r = await postMr(owner, song.id);
  expect(r.status).toBe(200);
  const after = mrIdOf(r.body.data!)!;
  expect(after).not.toBe(before);
  const log = await dbQuery<{ reason: string; meta: { fromMediaId: string; toMediaId: string } }>(
    `SELECT reason, meta FROM "AuditLog" WHERE action = 'song.mr' AND "targetId" = $1`,
    [song.id],
  );
  expect(log).toEqual([{ reason: "MR 교체", meta: { fromMediaId: before, toMediaId: after } }]);
  expect(await dbQuery(`SELECT id FROM "MediaFile" WHERE id = $1`, [before])).toHaveLength(1);
  expect((await row(song.id)).mrLocked).toBe(false);
});

test("운영자 확인: 검토한 MR 식별자 누락은 400, 불일치는 409 MR_CHANGED, 일치하면 확인되고 MR이 고정된다", async () => {
  const owner = await newUser("창작");
  const song = await uploadSong(owner);
  const missing = await review(song.id, { to: "confirmed" });
  expect(missing.status).toBe(400);
  expect(missing.body.error?.fields?.mrId).toBeTruthy();
  const heard = mrIdOf(song)!;
  expect((await postMr(owner, song.id)).status).toBe(200); // 운영자가 듣는 사이 창작자가 교체
  const stale = await review(song.id, { to: "confirmed", mrId: heard });
  expect(stale.status).toBe(409);
  expect(stale.body.error?.code).toBe("MR_CHANGED");
  expect(await row(song.id)).toMatchObject({ rightsStatus: "pending", mrLocked: false });
  const cur = (await row(song.id)).mrId!;
  const ok = await review(song.id, { to: "confirmed", mrId: cur });
  expect(ok.status).toBe(200);
  expect(ok.body.data).toMatchObject({ rightsStatus: "confirmed", mrLocked: true });
  const [log] = await dbQuery<{ meta: { mrId: string } }>(`SELECT meta FROM "AuditLog" WHERE action = 'rights.confirm' AND "targetId" = $1`, [song.id]);
  expect(log.meta.mrId).toBe(cur);
});

test("MR 없는 곡(MR 필수 도입 전 데이터)은 확인할 수 없고 보완 요청은 된다", async () => {
  const owner = await newUser("창작");
  const legacy = await uploadSong(owner);
  await dbQuery(`UPDATE "Song" SET "mrId" = NULL WHERE id = $1`, [legacy.id]);
  const noMr = await review(legacy.id, { to: "confirmed", mrId: mrIdOf(legacy) });
  expect(noMr.status).toBe(409);
  expect(noMr.body.error?.code).toBe("MR_REQUIRED");
  expect((await review(legacy.id, { to: "rejected", reason: "MR을 올려 주세요" })).status).toBe(200);
  // 한 번도 확인되지 않았으므로 MR을 올릴 수 있다
  expect((await postMr(owner, legacy.id)).status).toBe(200);
});

test("한 번 확인된 곡은 보완 요청·재제출·숨김·복구 뒤에도 MR을 바꿀 수 없다(409 MR_LOCKED)", async () => {
  const owner = await newUser("창작");
  const song = await publicSong(owner);
  const locked = async () => {
    const r = await postMr(owner, song.id);
    expect(r.status).toBe(409);
    return r.body.error?.code;
  };
  expect(await locked()).toBe("MR_LOCKED");
  // 보완 요청 → 권리 상태는 rejected지만 MR은 고정
  expect((await review(song.id, { to: "rejected", reason: "증빙 보완" })).status).toBe(200);
  expect(await row(song.id)).toMatchObject({ rightsStatus: "rejected", mrLocked: true });
  expect(await locked()).toBe("MR_LOCKED");
  // 창작자 재제출 → pending, 여전히 고정
  await owner.api.post(`/api/songs/${song.id}/rights`, { origin: "original", licenseNote: "보완 제출" });
  expect(await row(song.id)).toMatchObject({ rightsStatus: "pending", mrLocked: true });
  expect(await locked()).toBe("MR_LOCKED");
  // 다시 확인(같은 MR) → 숨김 → 복구, 고정 유지
  expect((await review(song.id, { to: "confirmed", mrId: mrIdOf(song) })).status).toBe(200);
  expect((await admin(`/api/admin/songs/${song.id}/moderation`, { to: "taken-down", reason: "검사 숨김" })).status).toBe(200);
  expect(await locked()).toBe("TAKEN_DOWN");
  expect((await admin(`/api/admin/songs/${song.id}/moderation`, { to: "active", reason: "검사 복구" })).status).toBe(200);
  expect(await locked()).toBe("MR_LOCKED");
  expect((await row(song.id)).mrId).toBe(mrIdOf(song));
});

test("동시 요청: 운영자 확인과 MR 교체가 겹쳐도 운영자가 들은 MR로만 확인되고, 확인 뒤 교체는 거부된다", async () => {
  const owner = await newUser("창작");
  const outcomes = new Set<string>();
  // 교체 요청은 파일 검사(ffprobe) 뒤에 잠금을 잡으므로, 확인 요청을 0~1.5초 늦춰 보내 두 순서가 모두 실제로 겹치게 한다
  for (const delay of [0, 50, 100, 200, 300, 500, 800, 1500]) {
    const song = await uploadSong(owner);
    const heard = mrIdOf(song)!;
    const [mr, rv] = await Promise.all([
      postMr(owner, song.id),
      new Promise((r) => setTimeout(r, delay)).then(() => review(song.id, { to: "confirmed", mrId: heard })),
    ]);
    const r = await row(song.id);
    if (rv.status === 200) {
      // 확인이 먼저: 교체는 고정 때문에 거부, MR은 운영자가 들은 그대로
      expect(mr.status).toBe(409);
      expect(mr.body.error?.code).toBe("MR_LOCKED");
      expect(r).toMatchObject({ rightsStatus: "confirmed", mrLocked: true, mrId: heard });
      outcomes.add("confirm-first");
    } else {
      // 교체가 먼저: 확인은 MR이 달라 거부, 고정되지 않음
      expect(rv.status).toBe(409);
      expect(rv.body.error?.code).toBe("MR_CHANGED");
      expect(mr.status).toBe(200);
      expect(r.rightsStatus).toBe("pending");
      expect(r.mrLocked).toBe(false);
      expect(r.mrId).not.toBe(heard);
      outcomes.add("replace-first");
    }
  }
  expect([...outcomes].sort()).toEqual(["confirm-first", "replace-first"]);
});

test("DB 제약: 확인된 곡에서 MR을 없앨 수 없고, 확인 대기 곡은 MR 없이 둘 수 있다", async () => {
  const owner = await newUser("창작");
  const song = await publicSong(owner);
  await expect(dbQuery(`UPDATE "Song" SET "mrId" = NULL WHERE id = $1`, [song.id])).rejects.toThrow(/Song_confirmed_has_mr_check/);
  const pending = await uploadSong(owner);
  await dbQuery(`UPDATE "Song" SET "mrId" = NULL WHERE id = $1`, [pending.id]);
  expect((await row(pending.id)).mrId).toBeNull();
});
