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
