import pg from "pg";
import "./env";

/**
 * 검사용 DB 직접 조작. 시계를 움직일 수 없는 서버 쪽 시간 조건(마감 경과)을 만들 때만 쓴다.
 * DB 이름이 _test로 끝나지 않으면 거부한다.
 */
async function withDb<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.TEST_DATABASE_URL ?? "";
  if (!new URL(url).pathname.endsWith("_test")) throw new Error("검사용 DB가 아닙니다");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** 챌린지 마감 시각을 바꾼다(상태는 그대로 둔다: 서버가 다음 읽기·쓰기 때 스스로 마감 처리하는지 확인하기 위해) */
export function setChallengeDeadline(id: string, at: Date) {
  // 컬럼은 시간대 없는 UTC 시각(timestamp(3))이다. Date를 그대로 넘기면 pg가 로컬 시간대로 적으므로 UTC 문자열로 넘긴다
  const utc = at.toISOString().replace("T", " ").replace("Z", "");
  return withDb((c) => c.query(`UPDATE "Challenge" SET "deadline" = $1::timestamp WHERE "id" = $2`, [utc, id]));
}

/** 검사용 DB 직접 조회(검증용). 매개변수 바인딩만 쓴다 */
export function dbQuery<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return withDb(async (c) => (await c.query(sql, params)).rows as T[]);
}

/**
 * 권리 확인된 공개 곡 n개를 한 번에 넣는다(목록·페이지 경계 검사용 — 업로드 API로 수백 개를 올리면 요청 제한·시간이 맞지 않음).
 * 원곡 음원 없음(미리듣기 없는 곡), 제목은 `${prefix} 0001` 형식, 곡 번호는 DB 순번.
 * 확인된 곡은 MR이 필수(DB 제약, D-53)라 MR 행을 함께 넣는다. 파일은 없다(목록 검사 전용, 재생하지 않음).
 */
export function insertPublicSongs(creatorId: string, prefix: string, n: number): Promise<{ id: string; number: number; title: string }[]> {
  return withDb(async (c) => {
    const r = await c.query(
      `WITH g AS (
         SELECT g, 'bulk_' || md5($2 || g::text) AS sid, 'bulkmr_' || md5($2 || g::text) AS mid FROM generate_series(1, $3::int) AS g
       ), m AS (
         INSERT INTO "MediaFile" ("id", "ownerId", "kind", "storageKey", "mime", "format", "sizeBytes", "durationMs", "sha256", "originalName")
         SELECT mid, $1, 'mr', 'mr/00/' || gen_random_uuid() || '.mp3', 'audio/mpeg', 'mp3', 1, 1000, md5(mid) || md5(mid), 'bulk-mr.mp3' FROM g
         RETURNING "id"
       )
       INSERT INTO "Song" ("id", "title", "creatorId", "genre", "voice", "lyricLine", "lyrics", "rightsStatus", "origin", "licenseNote", "coverTerms", "sha256", "updatedAt", "mrId", "mrLockedAt")
       SELECT sid, $2 || ' ' || lpad(g::text, 4, '0'), $1, '발라드', '목소리 무관', '', '검사용 가사', 'confirmed', 'original', '검사용', 'SNS 커버 게시 허용', md5($2 || g::text) || md5(g::text), now(),
              mid, (now() AT TIME ZONE 'UTC')
       FROM g
       RETURNING "id", "number", "title"`,
      [creatorId, prefix, n],
    );
    return (r.rows as { id: string; number: number; title: string }[]).sort((a, b) => a.number - b.number);
  });
}
