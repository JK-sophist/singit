/**
 * Phase 2 독립 검수(docs/audit/CODEX_PHASE2_AUDIT.md) P2-01·02·04·05 회귀 — 서버 API 기준.
 * 각 테스트는 자기 회원·곡·신고를 새로 만든다.
 */
import { createHash } from "node:crypto";
import { expect, test, type APIResponse } from "@playwright/test";
import { addCover, asDemo, client, newUser, publicSong, uploadSong, youtubeUrl, type Client, type TestUser } from "../support/api";
import { dbQuery, insertPublicSongs } from "../support/db";

type Rep = { id: string; status: string; target?: { state: string | null; isPublic: boolean; blockers: string[] } | null };

const anon = () => client();
const admin = () => asDemo("demoadmin");

async function report(by: TestUser, type: "song" | "cover", id: string, reason = "스팸") {
  return by.api.post<Rep>("/api/reports", { targetType: type, targetId: id, reason, detail: "검사 신고" });
}
async function act(a: Client, id: string, action: string, reason = `검사 사유 ${action}`) {
  return a.post<Rep>(`/api/admin/reports/${id}`, { action, reason });
}
async function notices(u: TestUser) {
  return u.api.get<{ text: string }[]>("/api/me/notifications");
}
async function status(c: Client, path: string) {
  return (await c.ctx.get(path)).status();
}
async function songRow(id: string) {
  return (await dbQuery<{ moderationStatus: string; adminHidden: boolean }>(`SELECT "moderationStatus", "adminHidden" FROM "Song" WHERE id = $1`, [id]))[0];
}
async function coverRow(id: string) {
  return (await dbQuery<{ status: string; adminRemoved: boolean }>(`SELECT status, "adminRemoved" FROM "Cover" WHERE id = $1`, [id]))[0];
}
/** 곡의 기대 상태: 운영자 숨김 또는 게시중단·소명 중 신고가 있으면 taken-down */
async function expectedSongState(id: string) {
  const [s] = await dbQuery<{ hidden: boolean; n: number }>(
    `SELECT s."adminHidden" AS hidden, (SELECT count(*)::int FROM "Report" r WHERE r."songId" = s.id AND r.status IN ('taken-down','appealed')) AS n FROM "Song" s WHERE s.id = $1`,
    [id],
  );
  return s.hidden || s.n > 0 ? "taken-down" : "active";
}

/** 공개 곡에 서로 다른 신고자 두 명의 신고 A, B */
async function songWithTwoReports() {
  const creator = await newUser("창작");
  const song = await publicSong(creator, { title: `제재검사 ${Date.now().toString(36)}` });
  const a = await report(await newUser("신고A"), "song", song.id, "권리 침해");
  const b = await report(await newUser("신고B"), "song", song.id, "스팸");
  return { creator, song, a, b };
}

test.describe("P2-01 게시물의 모든 제재 사유를 반영", () => {
  test("곡: A·B 게시중단 → A만 소명 수용 → B가 남아 비공개(상세·목록·검색·음원) → B까지 해소 후에만 공개", async () => {
    const { creator, song, a, b } = await songWithTwoReports();
    const ad = await admin();
    await act(ad, a.id, "takedown");
    await act(ad, b.id, "takedown");
    const v = await anon();
    expect(await status(v, `/api/songs/${song.id}`)).toBe(404);

    await creator.api.post(`/api/reports/${a.id}/appeal`, { text: "직접 만든 곡이고 증빙이 있어요." });
    const restoredA = await act(ad, a.id, "restore", "소명 자료 확인, 권리 침해 아님");
    expect(restoredA.status).toBe("restored");
    expect(restoredA.target).toMatchObject({ state: "taken-down", isPublic: false });
    expect(restoredA.target!.blockers.join()).toContain("게시중단·소명 중인 신고 1건");

    // B가 남아 있으므로 비회원에게는 어디에도 보이지 않는다
    expect((await songRow(song.id)).moderationStatus).toBe("taken-down");
    expect(await status(v, `/api/songs/${song.id}`)).toBe(404);
    expect(await status(v, song.audioUrl!)).toBe(404);
    const cat = await v.get<{ songs: { id: string }[] }>("/api/catalog");
    expect(cat.songs.some((s) => s.id === song.id)).toBe(false);
    const found = await v.get<{ songs: { id: string }[] }>(`/api/songs?q=${encodeURIComponent(song.title)}`);
    expect(found.songs).toHaveLength(0);
    // 당사자 알림: '소명 수용'과 '실제 공개'를 구분
    const n1 = (await notices(creator)).map((n) => n.text);
    expect(n1.some((t) => t.includes("소명이 받아들여졌어요. 다만") && t.includes("아직 공개되지 않아요"))).toBe(true);
    expect(n1.some((t) => t.includes("다시 공개됐어요"))).toBe(false);

    await creator.api.post(`/api/reports/${b.id}/appeal`, { text: "광고가 아니라 직접 부른 곡이에요." });
    const restoredB = await act(ad, b.id, "restore", "스팸 아님 확인");
    expect(restoredB.target).toMatchObject({ state: "active", isPublic: true, blockers: [] });
    expect(await status(v, `/api/songs/${song.id}`)).toBe(200);
    expect(await status(v, song.audioUrl!)).toBe(200);
    expect((await notices(creator)).some((n) => n.text.includes("소명이 받아들여져 다시 공개됐어요"))).toBe(true);
  });

  test("권리 미확인 곡은 신고 제재가 모두 해소돼도 공개되지 않는다", async () => {
    const { creator, song, a, b } = await songWithTwoReports();
    const ad = await admin();
    await act(ad, a.id, "takedown");
    await act(ad, b.id, "dismiss", "스팸 아님");
    // 운영자가 권리 정보 보완을 요청(비공개 사유가 하나 더 생김)
    await ad.post(`/api/admin/songs/${song.id}/rights`, { to: "rejected", reason: "생성 당시 플랜 증빙 필요" });
    await creator.api.post(`/api/reports/${a.id}/appeal`, { text: "권리 침해가 아니에요. 자료를 냈어요." });
    const r = await act(ad, a.id, "restore", "권리 침해 아님");
    expect(r.target).toMatchObject({ state: "active", isPublic: false });
    expect(r.target!.blockers).toContain("권리 정보 보완 요청");
    expect(await status(await anon(), `/api/songs/${song.id}`)).toBe(404);
    expect((await notices(creator)).some((n) => n.text.includes("권리 정보 보완 요청 때문에 아직 공개되지 않아요"))).toBe(true);
  });

  test("커버: 검토 중 두 건 중 하나 기각해도 검토 표시·목소리 수 제외 유지 / 게시중단 두 건 중 하나 복구해도 내림 유지", async () => {
    const creator = await newUser("창작");
    const song = await publicSong(creator);
    const singer = await newUser("가창");
    const cover = await addCover(singer, song.id);
    const ad = await admin();
    const a = await report(await newUser("신고A"), "cover", cover.id);
    const b = await report(await newUser("신고B"), "cover", cover.id, "부적절한 콘텐츠");
    await act(ad, a.id, "review", "");
    await act(ad, b.id, "review", "");
    expect((await coverRow(cover.id)).status).toBe("reported");
    const d = await act(ad, a.id, "dismiss", "스팸 아님");
    expect(d.target).toMatchObject({ state: "reported", isPublic: false });
    expect((await coverRow(cover.id)).status).toBe("reported");
    // 공개 목록에서 목소리 수(valid)에 들어가지 않는다
    const bundle = await (await anon()).get<{ covers: { id: string; status: string }[] }>(`/api/songs/${song.id}`);
    expect(bundle.covers.find((c) => c.id === cover.id)?.status).toBe("reported");

    await act(ad, b.id, "takedown", "부적절한 장면 확인");
    expect((await coverRow(cover.id)).status).toBe("removed");
    const c = await report(await newUser("신고C"), "cover", cover.id).catch((e: Error) => e);
    expect(String(c)).toMatch(/404/); // 내려간 커버는 신고 대상이 아님

    // 두 번째 게시중단 사유를 만들기 위해 새 커버로 같은 경로 확인
    const cover2 = await addCover(singer, song.id);
    const x = await report(await newUser("신고X"), "cover", cover2.id);
    const y = await report(await newUser("신고Y"), "cover", cover2.id);
    await act(ad, x.id, "takedown");
    await act(ad, y.id, "takedown");
    await singer.api.post(`/api/reports/${x.id}/appeal`, { text: "직접 부른 영상이에요." });
    const rx = await act(ad, x.id, "restore", "소명 수용");
    expect(rx.target).toMatchObject({ state: "removed", isPublic: false });
    expect((await coverRow(cover2.id)).status).toBe("removed");
    expect((await notices(singer)).some((n) => n.text.includes("커버 소명이 받아들여졌어요. 다만"))).toBe(true);
    await singer.api.post(`/api/reports/${y.id}/appeal`, { text: "직접 부른 영상이에요." });
    const ry = await act(ad, y.id, "restore", "소명 수용");
    expect(ry.target).toMatchObject({ state: "valid", isPublic: true });
  });

  test("운영자 직접 숨김은 신고의 소명 수용으로 풀리지 않는다", async () => {
    const { creator, song, a } = await songWithTwoReports();
    const ad = await admin();
    await ad.post(`/api/admin/songs/${song.id}/moderation`, { to: "taken-down", reason: "운영 정책 위반 검토" });
    await act(ad, a.id, "takedown");
    await creator.api.post(`/api/reports/${a.id}/appeal`, { text: "권리 침해가 아니에요." });
    const r = await act(ad, a.id, "restore", "소명 수용");
    expect(r.target).toMatchObject({ state: "taken-down", isPublic: false });
    expect(r.target!.blockers).toContain("운영자 직접 숨김");
    expect(await songRow(song.id)).toEqual({ moderationStatus: "taken-down", adminHidden: true });
    expect(await status(await anon(), `/api/songs/${song.id}`)).toBe(404);
    // 신고로 내려간 곡을 '운영자 숨김 해제'로 풀 수는 없다(숨김이 없으면 409)
    const other = await songWithTwoReports();
    await act(ad, other.a.id, "takedown");
    const res = await ad.ctx.post(`/api/admin/songs/${other.song.id}/moderation`, { data: { to: "active", reason: "임의 해제 시도" }, headers: { "x-csrf-token": ad.csrf } });
    expect(res.status()).toBe(409);
    expect((await songRow(other.song.id)).moderationStatus).toBe("taken-down");
    // 운영자 숨김 해제 → 남은 제재가 없으므로 공개
    const un = await ad.post<{ moderation: { isPublic: boolean } }>(`/api/admin/songs/${song.id}/moderation`, { to: "active", reason: "검토 끝, 위반 없음" });
    expect(un.moderation.isPublic).toBe(true);
    expect(await status(await anon(), `/api/songs/${song.id}`)).toBe(200);
  });

  test("동시 처리: 복구·복구, 복구·중단을 동시에 보내도 제재·게시물·알림·감사 로그가 일치한다", async () => {
    const ad = await admin();
    const ad2 = await admin();
    for (let round = 0; round < 3; round++) {
      // (1) 두 소명을 동시에 수용 → 최종 공개, '다시 공개' 알림은 정확히 한 번
      const { creator, song, a, b } = await songWithTwoReports();
      await act(ad, a.id, "takedown");
      await act(ad, b.id, "takedown");
      await creator.api.post(`/api/reports/${a.id}/appeal`, { text: "소명 A 내용입니다." });
      await creator.api.post(`/api/reports/${b.id}/appeal`, { text: "소명 B 내용입니다." });
      const [ra, rb] = await Promise.all([act(ad, a.id, "restore", "A 수용"), act(ad2, b.id, "restore", "B 수용")]);
      expect([ra.target!.isPublic, rb.target!.isPublic].sort()).toEqual([false, true]);
      expect((await songRow(song.id)).moderationStatus).toBe("active");
      const texts = (await notices(creator)).map((n) => n.text);
      expect(texts.filter((t) => t.includes("다시 공개됐어요"))).toHaveLength(1);
      expect(texts.filter((t) => t.includes("소명이 받아들여졌어요. 다만"))).toHaveLength(1);
      const logs = await dbQuery<{ toState: string }>(`SELECT "toState" FROM "AuditLog" WHERE "targetType" = 'song' AND "targetId" = $1 AND action = 'song.moderate' ORDER BY at, id`, [song.id]);
      expect(logs.map((l) => l.toState)).toEqual(["taken-down", "active"]);

      // (2) 한 신고 복구와 다른 신고 게시중단을 동시에 → 최종 상태는 남은 제재로 계산한 값과 같다
      const t = await songWithTwoReports();
      await act(ad, t.a.id, "takedown");
      await t.creator.api.post(`/api/reports/${t.a.id}/appeal`, { text: "소명 내용입니다." });
      await Promise.all([act(ad, t.a.id, "restore", "A 수용"), act(ad2, t.b.id, "takedown", "B 중단")]);
      const row = await songRow(t.song.id);
      expect(row.moderationStatus).toBe("taken-down");
      expect(row.moderationStatus).toBe(await expectedSongState(t.song.id));
      const last = await dbQuery<{ toState: string }>(
        `SELECT "toState" FROM "AuditLog" WHERE "targetType" = 'song' AND "targetId" = $1 AND action = 'song.moderate' ORDER BY at DESC, id DESC LIMIT 1`,
        [t.song.id],
      );
      expect(last[0].toState).toBe(row.moderationStatus);
    }
  });
});

test.describe("P2-02 커버 조건 동의 서버 강제·기록", () => {
  async function counts(songId: string, creatorId: string) {
    const [r] = await dbQuery<{ covers: number; notes: number; logs: number }>(
      `SELECT (SELECT count(*)::int FROM "Cover" WHERE "songId" = $1) AS covers,
              (SELECT count(*)::int FROM "Notification" WHERE "userId" = $2) AS notes,
              (SELECT count(*)::int FROM "AuditLog" WHERE action = 'cover.create' AND meta->>'songId' = $1) AS logs`,
      [songId, creatorId],
    );
    return r;
  }

  test("agree 누락·false·문자열 \"true\"·1은 400이고 커버·알림·감사 로그가 생기지 않는다. true만 등록되고 동의 기록이 남는다", async () => {
    const creator = await newUser("창작");
    const song = await publicSong(creator);
    const singer = await newUser("가창");
    const before = await counts(song.id, creator.id);
    for (const agree of [undefined, false, "true", 1, null]) {
      const body: Record<string, unknown> = { songId: song.id, url: youtubeUrl() };
      if (agree !== undefined) body.agree = agree;
      const res: APIResponse = await singer.api.ctx.post("/api/covers", { data: body, headers: { "x-csrf-token": singer.api.csrf } });
      expect(res.status(), JSON.stringify(agree)).toBe(400);
      const j = await res.json();
      expect(j.error.fields.agree).toBe("커버 조건에 동의해야 등록할 수 있어요.");
    }
    expect(await counts(song.id, creator.id)).toEqual(before);

    const terms = (await dbQuery<{ coverTerms: string }>(`SELECT "coverTerms" FROM "Song" WHERE id = $1`, [song.id]))[0].coverTerms;
    const t0 = Date.now();
    const cover = await singer.api.post<{ id: string }>("/api/covers", { songId: song.id, url: youtubeUrl(), agree: true, agreedTerms: terms });
    const after = await counts(song.id, creator.id);
    expect(after).toEqual({ covers: before.covers + 1, notes: before.notes + 1, logs: before.logs + 1 });
    const [rec] = await dbQuery<{ consent: string; consentAt: string; consentTerms: string; consentTermsSha256: string; singerId: string }>(
      `SELECT consent, to_char("consentAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "consentAt", "consentTerms", "consentTermsSha256", "singerId" FROM "Cover" WHERE id = $1`,
      [cover.id],
    );
    expect(rec.consent).toBe("agreed");
    expect(rec.singerId).toBe(singer.id);
    expect(rec.consentTerms).toBe(terms);
    expect(rec.consentTermsSha256).toBe(createHash("sha256").update(terms, "utf8").digest("hex"));
    expect(Math.abs(Date.parse(rec.consentAt) - t0)).toBeLessThan(60_000);

    // 곡의 조건이 나중에 바뀌어도 당시 동의 내용이 남는다(운영자 화면 데이터)
    await dbQuery(`UPDATE "Song" SET "coverTerms" = '바뀐 조건: 상업적 이용 금지' WHERE id = $1`, [song.id]);
    const list = await (await admin()).get<{ covers: { id: string; record: { consent: string; consentTerms: string } }[] }>("/api/admin/covers");
    expect(list.covers.find((c) => c.id === cover.id)?.record).toMatchObject({ consent: "agreed", consentTerms: terms });
    // 화면에 보였던 조건과 지금 조건이 다르면 거부(다른 조건에 동의한 것으로 기록하지 않음)
    const stale = await singer.api.ctx.post("/api/covers", { data: { songId: song.id, url: youtubeUrl(), agree: true, agreedTerms: terms }, headers: { "x-csrf-token": singer.api.csrf } });
    expect(stale.status()).toBe(409);
    expect((await stale.json()).error.code).toBe("TERMS_CHANGED");
    expect((await counts(song.id, creator.id)).covers).toBe(after.covers);
  });

  test("동의 기록 도입 전 커버(시연 데이터)는 legacy-unknown이고 동의 시각을 꾸며 넣지 않는다", async () => {
    const rows = await dbQuery<{ n: number; bad: number }>(
      `SELECT count(*)::int AS n, count(*) FILTER (WHERE "consentAt" IS NOT NULL OR "consentTerms" IS NOT NULL)::int AS bad FROM "Cover" WHERE "isDemo" AND consent = 'legacy-unknown'`,
    );
    expect(rows[0].n).toBeGreaterThan(0);
    expect(rows[0].bad).toBe(0);
    const list = await (await admin()).get<{ covers: { record: { consent: string; consentAt: string | null } }[] }>("/api/admin/covers");
    expect(list.covers.some((c) => c.record.consent === "legacy-unknown" && c.record.consentAt === null)).toBe(true);
    // 공개 응답에는 동의 기록이 없다(가창자 본인·운영자만)
    const pub = await (await anon()).get<{ covers: Record<string, unknown>[] }>("/api/catalog");
    expect(pub.covers.every((c) => !("record" in c))).toBe(true);
  });
});

test.describe("P2-04 조건을 모두 적용한 뒤 페이지 제한", () => {
  test("같은 검색어 A(커버 있음)·B(첫 커버 대기): waiting-first&limit=1이 B, 모집 중·커서도 정의대로", async () => {
    const creator = await newUser("창작");
    const tag = `P2F${Date.now().toString(36)}`;
    const a = await publicSong(creator, { title: `${tag} 가` });
    const b = await publicSong(creator, { title: `${tag} 나` });
    await addCover(await newUser("가창"), a.id);
    const v = await anon();
    type Page = { songs: { id: string }[]; page: { nextCursor: number | null } };
    const w1 = await v.get<Page>(`/api/songs?q=${tag}&filter=waiting-first&limit=1`);
    expect(w1.songs.map((s) => s.id)).toEqual([b.id]);
    expect(w1.page.nextCursor).toBeNull();
    const w2 = await v.get<Page>(`/api/songs?q=${tag}&status=waiting-first&limit=1`);
    expect(w2.songs.map((s) => s.id)).toEqual([b.id]);
    // 모집 중 = 커버를 받는 곡 전부(첫 커버 대기 포함), 번호순 + 커서
    const r1 = await v.get<Page>(`/api/songs?q=${tag}&status=recruiting&limit=1`);
    expect(r1.songs.map((s) => s.id)).toEqual([a.id]);
    expect(r1.page.nextCursor).not.toBeNull();
    const r2 = await v.get<Page>(`/api/songs?q=${tag}&status=recruiting&limit=1&cursor=${r1.page.nextCursor}`);
    expect(r2.songs.map((s) => s.id)).toEqual([b.id]);
    expect(r2.page.nextCursor).toBeNull();
    expect((await v.get<Page>(`/api/songs?q=${tag}&status=closed`)).songs).toHaveLength(0);
    // 번호·창작자·장르 검색은 그대로
    expect((await v.get<Page>(`/api/songs?q=${(a as { number?: number }).number ?? ""}`)).songs.length).toBeGreaterThan(0);
    expect((await v.get<Page>(`/api/songs?q=${encodeURIComponent(creator.name)}&status=waiting-first`)).songs.map((s) => s.id)).toEqual([b.id]);
  });

  test("200개 경계: limit=200 뒤의 곡도 커서로 닿는다", async () => {
    const creator = await newUser("창작");
    const tag = `P2B${Date.now().toString(36)}`;
    const rows = await insertPublicSongs(creator.id, tag, 205);
    const v = await anon();
    type Page = { songs: { id: string; number: number }[]; page: { nextCursor: number | null } };
    const p1 = await v.get<Page>(`/api/songs?q=${tag}&limit=200`);
    expect(p1.songs).toHaveLength(200);
    expect(p1.page.nextCursor).toBe(rows[199].number);
    const p2 = await v.get<Page>(`/api/songs?q=${tag}&limit=200&cursor=${p1.page.nextCursor}`);
    expect(p2.songs.map((s) => s.id)).toEqual(rows.slice(200).map((r) => r.id));
    expect(p2.page.nextCursor).toBeNull();
  });
});

test.describe("P2-05 운영 처리 사유 계약", () => {
  test("게시중단·기각·소명 수용·소명 기각은 사유 누락·공백이면 400, 상태·기록 그대로. 검토 시작은 사유 없이 가능", async () => {
    const { creator, song, a, b } = await songWithTwoReports();
    const ad = await admin();
    const logCount = async () =>
      (await dbQuery<{ n: number }>(`SELECT count(*)::int AS n FROM "AuditLog" WHERE "targetId" IN ($1, $2, $3)`, [a.id, b.id, song.id]))[0].n;
    const statusOf = async (id: string) => (await dbQuery<{ status: string }>(`SELECT status FROM "Report" WHERE id = $1`, [id]))[0].status;
    const post = (id: string, body: unknown) => ad.ctx.post(`/api/admin/reports/${id}`, { data: body, headers: { "x-csrf-token": ad.csrf } });

    const before = await logCount();
    for (const action of ["takedown", "dismiss"]) {
      for (const reason of [undefined, "", "   ", " a "]) {
        const res = await post(a.id, reason === undefined ? { action } : { action, reason });
        expect(res.status(), `${action} ${JSON.stringify(reason)}`).toBe(400);
        expect((await res.json()).error.fields.reason).toContain("처리 사유");
      }
    }
    expect(await statusOf(a.id)).toBe("received");
    expect(await logCount()).toBe(before);

    // 검토 시작은 사유 없이 가능(소명 요청 안내 문구로 기록)
    expect((await post(a.id, { action: "review" })).status()).toBe(200);
    await act(ad, a.id, "takedown", "권리 침해 소지 확인");
    expect((await notices(creator)).some((n) => n.text.includes("사유: 권리 침해 소지 확인"))).toBe(true);
    await creator.api.post(`/api/reports/${a.id}/appeal`, { text: "직접 만든 곡이에요." });
    for (const action of ["restore", "uphold"]) {
      const n0 = await logCount();
      expect((await post(a.id, { action, reason: "  " })).status()).toBe(400);
      expect(await statusOf(a.id)).toBe("appealed");
      expect(await logCount()).toBe(n0);
    }
    const ok = await act(ad, a.id, "uphold", "제출 자료로 권리 확인 불가");
    expect(ok.status).toBe("taken-down");
    const logs = await dbQuery<{ action: string; reason: string }>(`SELECT action, reason FROM "AuditLog" WHERE "targetId" = $1 ORDER BY at, id`, [a.id]);
    expect(logs.at(-1)).toEqual({ action: "report.uphold", reason: "소명 검토 결과 게시중단 유지: 제출 자료로 권리 확인 불가" });
    // 당사자 이력(내 곡 관리 신고 기록)에도 사유가 보인다
    const mine = await creator.api.get<{ reports: { id: string; log: { action: string }[] }[] }>(`/api/me/songs/${song.id}`);
    expect(mine.reports.find((r) => r.id === a.id)?.log.some((l) => l.action.includes("제출 자료로 권리 확인 불가"))).toBe(true);
    void b;
  });

  test("권리 보완 요청도 사유 2자 이상", async () => {
    const creator = await newUser("창작");
    const s = await uploadSong(creator);
    const ad = await admin();
    const res = await ad.ctx.post(`/api/admin/songs/${s.id}/rights`, { data: { to: "rejected", reason: " x " }, headers: { "x-csrf-token": ad.csrf } });
    expect(res.status()).toBe(400);
    expect((await dbQuery<{ rightsStatus: string }>(`SELECT "rightsStatus" FROM "Song" WHERE id = $1`, [s.id]))[0].rightsStatus).toBe("pending");
  });
});

test.describe("P2-03 예약 저장 계정 확인(Codex 검증 V-01)", () => {
  test("PUT의 ownerId가 세션 회원과 다르면 409 OWNER_MISMATCH이고 목록이 바뀌지 않는다. 같으면(또는 없으면) 저장된다", async () => {
    const a = await newUser("예약A");
    const b = await newUser("예약B");
    await b.api.post("/api/me/queue", { songIds: ["s1008"] }, "PUT");
    const res = await b.api.ctx.put("/api/me/queue", { data: { songIds: ["s1005"], ownerId: a.id }, headers: { "x-csrf-token": b.api.csrf } });
    expect(res.status()).toBe(409);
    expect((await res.json()).error.code).toBe("OWNER_MISMATCH");
    expect((await b.api.get<{ songIds: string[] }>("/api/me/queue")).songIds).toEqual(["s1008"]);
    expect((await b.api.post<{ songIds: string[] }>("/api/me/queue", { songIds: ["s1005", "s1008"], ownerId: b.id }, "PUT")).songIds).toEqual(["s1005", "s1008"]);
    expect((await b.api.post<{ songIds: string[] }>("/api/me/queue", { songIds: ["s1009"] }, "PUT")).songIds).toEqual(["s1009"]);
  });
});
