/**
 * 요청 제한기 검사(별도 프로세스에서 실행: 검사용 DB, 배수 1 = 운영과 같은 숫자).
 * tests/unit/rate-limit.spec.ts가 tsx로 실행하고 JSON 결과를 읽는다.
 */
import { randomBytes } from "node:crypto";
import { ApiError } from "../../src/server/errors";
import { enforceRateLimit, RATE } from "../../src/server/rate-limit";
import { db } from "../../src/server/db";

async function main() {
  if (!(process.env.DATABASE_URL ?? "").includes("_test")) throw new Error("검사용 DB가 아닙니다");
  const email = `limit_${randomBytes(4).toString("hex")}@example.test`;
  const rule = RATE.loginAccount(email);
  let passed = 0;
  let blocked: { status: number; retryAfter: string | undefined } | null = null;
  for (let i = 0; i < rule.limit + 1; i++) {
    try {
      await enforceRateLimit([rule]);
      passed++;
    } catch (e) {
      if (e instanceof ApiError) blocked = { status: e.status, retryAfter: (e.headers as Record<string, string> | undefined)?.["Retry-After"] };
      break;
    }
  }
  // 다른 계정은 영향을 받지 않는다
  await enforceRateLimit([RATE.loginAccount(`other_${email}`)]);
  console.log(JSON.stringify({ limit: rule.limit, passed, blocked, presets: Object.fromEntries(Object.entries(RATE).map(([k, f]) => [k, (f as (x: string) => { limit: number; windowSec: number })("x")]).map(([k, r]) => [k, { limit: (r as { limit: number }).limit, windowSec: (r as { windowSec: number }).windowSec }])) }));
  await db().$disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
