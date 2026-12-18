/**
 * 시연 곡 MR 보완(D-53). 전체 재시드 없이, MR이 없는 시연 곡 1002·1006·1008·1010에만 시연 테스트 톤 MR을 붙인다.
 *   npx tsx scripts/demo-mr-backfill.ts            미리보기(dry-run, 아무것도 바꾸지 않음)
 *   npx tsx scripts/demo-mr-backfill.ts --apply    적용
 * - 대상: 아래 4곡 중 isDemo=true, 창작자도 시연 계정, 곡 번호가 fixture와 같고, 지금 MR이 없는 곡만. 실제 곡에는 절대 붙이지 않는다.
 * - 다시 실행해도 MR이 생긴 곡은 건너뛰므로 중복 생성되지 않는다(곡 행을 잠그고 mrId IS NULL을 다시 확인).
 * - 적용 전후로 실제 곡·커버 행, 기존 음원 행과 저장소 파일 SHA-256을 비교해 var/reports/에 남긴다. 하나라도 달라지면 실패로 끝난다.
 * - 1012(확인 대기, MR 없음 시연)는 대상이 아니다.
 * DB·저장소: 환경변수 DATABASE_URL·STORAGE_LOCAL_DIR(둘 다 주거나 둘 다 생략). 생략하면 .env(개발 DB).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

if (!process.env.DATABASE_URL !== !process.env.STORAGE_LOCAL_DIR) {
  console.error("[demo-mr] DATABASE_URL과 STORAGE_LOCAL_DIR은 둘 다 주거나 둘 다 생략해야 합니다(DB와 저장소가 어긋나지 않게).");
  process.exit(2);
}
if (!process.env.DATABASE_URL) process.loadEnvFile(".env");

const TARGETS = ["s1002", "s1006", "s1008", "s1010"] as const;
const APPLY = process.argv.includes("--apply");

const sha = (d: Uint8Array) => createHash("sha256").update(d).digest("hex");
const rowHash = (r: unknown) => sha(Buffer.from(JSON.stringify(r)));

async function main() {
  // env를 읽은 뒤에 서버 모듈을 불러온다(DB·저장소 설정이 처음 쓸 때 고정됨)
  const { db } = await import("../src/server/db");
  const { storage, newStorageKey } = await import("../src/server/storage");
  const { verifyAudio } = await import("../src/server/audio-check");
  const { writeAudit } = await import("../src/server/audit");
  const demo = await import("../src/lib/demo/fixtures");
  const { env } = await import("../src/server/env");

  const dbName = new URL(env().DATABASE_URL).pathname.slice(1);
  const storeDir = path.resolve(env().STORAGE_LOCAL_DIR);
  console.log(`[demo-mr] DB ${dbName}, 저장소 ${path.relative(process.cwd(), storeDir) || storeDir}, ${APPLY ? "적용(--apply)" : "미리보기(dry-run)"}`);

  /** 보존해야 할 것의 지문: 실제 곡·커버 전 행, 모든 음원 행, 저장소 파일 해시. 새 열(mrLockedAt)과 무관하게 열을 명시한다 */
  async function snapshot() {
    const realSongs = await db().$queryRaw<Record<string, unknown>[]>`
      SELECT id, number, title, "creatorId", "rightsStatus"::text, "moderationStatus"::text, "audioId", "mrId", sha256, lyrics, "coverPolicy"::text, "updatedAt"
      FROM "Song" WHERE NOT "isDemo" ORDER BY id`;
    const songs = await db().$queryRaw<{ id: string; isDemo: boolean; mrId: string | null; audioId: string | null; rightsStatus: string }[]>`
      SELECT id, "isDemo", "mrId", "audioId", "rightsStatus"::text AS "rightsStatus" FROM "Song" ORDER BY id`;
    const covers = await db().$queryRaw<Record<string, unknown>[]>`SELECT * FROM "Cover" ORDER BY id`;
    const media = await db().$queryRaw<{ id: string; sha256: string; storageKey: string; kind: string; isDemo: boolean }[]>`
      SELECT id, sha256, "storageKey", kind::text AS kind, "isDemo" FROM "MediaFile" ORDER BY id`;
    const files: Record<string, string | null> = {};
    for (const m of media) {
      try {
        files[m.id] = sha(readFileSync(path.join(storeDir, m.storageKey)));
      } catch {
        files[m.id] = null; // 파일 없음(검사용 가짜 행 등). 전후 비교만 한다
      }
    }
    return {
      counts: { songs: songs.length, realSongs: realSongs.length, covers: covers.length, media: media.length },
      realSongs: Object.fromEntries(realSongs.map((r) => [r.id as string, rowHash(r)])),
      covers: Object.fromEntries(covers.map((r) => [r.id as string, rowHash(r)])),
      media: Object.fromEntries(media.map((m) => [m.id, { sha256: m.sha256, storageKey: m.storageKey, file: files[m.id] }])),
      songs: Object.fromEntries(songs.map((s) => [s.id, s])),
      confirmedWithoutMr: songs.filter((s) => s.rightsStatus === "confirmed" && !s.mrId).map((s) => s.id),
    };
  }

  const before = await snapshot();
  const plan: { id: string; number: number; file: string; sha256: string; durationMs: number }[] = [];
  const skipped: { id: string; why: string }[] = [];
  for (const id of TARGETS) {
    const fx = demo.songs.find((s) => s.id === id)!;
    const [s] = await db().$queryRaw<{ id: string; number: number; isDemo: boolean; mrId: string | null; creatorId: string; creatorDemo: boolean }[]>`
      SELECT s.id, s.number, s."isDemo", s."mrId", s."creatorId", u."isDemo" AS "creatorDemo" FROM "Song" s JOIN "User" u ON u.id = s."creatorId" WHERE s.id = ${id}`;
    if (!s) skipped.push({ id, why: "곡 없음" });
    else if (!s.isDemo || !s.creatorDemo) skipped.push({ id, why: "시연 곡이 아님(실제 데이터는 건드리지 않음)" });
    else if (s.number !== fx.number || s.creatorId !== fx.creatorId) skipped.push({ id, why: "fixture와 번호·창작자가 다름" });
    else if (s.mrId) skipped.push({ id, why: "이미 MR 있음" });
    else if (!fx.mrUrl) skipped.push({ id, why: "fixture에 MR 없음" });
    else {
      const file = path.basename(fx.mrUrl);
      const data = new Uint8Array(readFileSync(path.join("demo/media", file)));
      const info = await verifyAudio(file, "audio/mpeg", data);
      plan.push({ id, number: s.number, file, sha256: sha(data), durationMs: info.durationMs });
    }
  }
  for (const p of plan) console.log(`[demo-mr] 대상 ${p.number}(${p.id}) ← ${p.file} sha256 ${p.sha256.slice(0, 12)}…`);
  for (const s of skipped) console.log(`[demo-mr] 건너뜀 ${s.id}: ${s.why}`);
  console.log(`[demo-mr] 지금 'confirmed인데 MR 없음' ${before.confirmedWithoutMr.length}곡: ${before.confirmedWithoutMr.join(", ") || "없음"}`);

  const created: { songId: string; mediaId: string; storageKey: string }[] = [];
  if (APPLY) {
    for (const p of plan) {
      const data = new Uint8Array(readFileSync(path.join("demo/media", p.file)));
      const key = newStorageKey("mr", "mp3");
      await storage().put(key, data);
      try {
        const mediaId = await db().$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Song" WHERE id = ${p.id} FOR UPDATE`;
          const [cur] = await tx.$queryRaw<{ mrId: string | null; creatorId: string }[]>`SELECT "mrId", "creatorId" FROM "Song" WHERE id = ${p.id}`;
          if (cur.mrId) throw new Error(`${p.id}: 그 사이 MR이 생겼습니다`);
          const m = await tx.mediaFile.create({
            data: { ownerId: cur.creatorId, kind: "mr", storageKey: key, mime: "audio/mpeg", format: "mp3", sizeBytes: data.byteLength, durationMs: p.durationMs, sha256: p.sha256, originalName: p.file, isDemo: true },
            select: { id: true },
          });
          const r = await tx.song.updateMany({ where: { id: p.id, mrId: null, isDemo: true }, data: { mrId: m.id } });
          if (r.count !== 1) throw new Error(`${p.id}: 갱신 실패`);
          await writeAudit({ actor: null, action: "song.mr", targetType: "song", targetId: p.id, reason: "시연 곡 MR 보완(D-53)", meta: { fromMediaId: null, toMediaId: m.id, demoBackfill: true } }, tx);
          return m.id;
        });
        created.push({ songId: p.id, mediaId, storageKey: key });
        console.log(`[demo-mr] 적용 ${p.id} → MR ${mediaId}`);
      } catch (e) {
        await storage().remove(key);
        throw e;
      }
    }
  }

  const after = await snapshot();
  // 전후 비교: 실제 곡·커버·기존 음원(행과 파일)은 그대로, 새 음원은 이번에 만든 것뿐, 바뀐 곡은 대상 시연 곡의 mrId뿐
  const problems: string[] = [];
  const same = (name: string, a: Record<string, unknown>, b: Record<string, unknown>) => {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) problems.push(`${name} ${k} 달라짐`);
  };
  same("실제 곡", before.realSongs, after.realSongs);
  same("커버", before.covers, after.covers);
  const newMedia = Object.keys(after.media).filter((k) => !(k in before.media));
  same("기존 음원", before.media, Object.fromEntries(Object.entries(after.media).filter(([k]) => k in before.media)));
  if (newMedia.sort().join() !== created.map((c) => c.mediaId).sort().join()) problems.push(`예상하지 않은 새 음원: ${newMedia.join(", ")}`);
  for (const c of created) if (after.media[c.mediaId].file !== plan.find((p) => p.id === c.songId)!.sha256) problems.push(`${c.songId} 새 MR 파일 해시 불일치`);
  for (const id of Object.keys(before.songs)) {
    const b = before.songs[id], a = after.songs[id];
    const changedMr = created.some((c) => c.songId === id);
    if (!a) problems.push(`곡 ${id} 사라짐`);
    else if (changedMr ? a.mrId !== created.find((c) => c.songId === id)!.mediaId || a.audioId !== b.audioId : JSON.stringify(a) !== JSON.stringify(b)) problems.push(`곡 ${id} 예상과 다르게 바뀜`);
  }

  const report = { at: new Date().toISOString(), db: dbName, mode: APPLY ? "apply" : "dry-run", plan, skipped, created, before: { counts: before.counts, confirmedWithoutMr: before.confirmedWithoutMr }, after: { counts: after.counts, confirmedWithoutMr: after.confirmedWithoutMr }, preserved: { realSongs: Object.keys(before.realSongs).length, covers: Object.keys(before.covers).length, media: Object.keys(before.media).length, filesChecked: Object.values(before.media).filter((m) => m.file).length }, problems };
  mkdirSync("var/reports", { recursive: true });
  const out = `var/reports/demo-mr-backfill-${dbName}-${report.at.replace(/[:.]/g, "")}.json`;
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`[demo-mr] 전후 비교: 실제 곡 ${report.preserved.realSongs} · 커버 ${report.preserved.covers} · 기존 음원 ${report.preserved.media}(파일 ${report.preserved.filesChecked}) 보존 확인, 문제 ${problems.length}건`);
  console.log(`[demo-mr] 적용 후 'confirmed인데 MR 없음' ${after.confirmedWithoutMr.length}곡${APPLY ? "" : "(미리보기라 그대로)"}. 보고서 ${out}`);
  if (problems.length) {
    for (const p of problems) console.error(`[demo-mr] ✗ ${p}`);
    process.exitCode = 1;
  }
  await db().$disconnect();
}

main().catch((e) => {
  console.error(`[demo-mr] 실패: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
