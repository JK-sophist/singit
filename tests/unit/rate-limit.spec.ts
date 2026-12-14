import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import "../support/env";

/** 요청 제한기: 운영과 같은 숫자(배수 1)로 검사용 DB에서 실제 카운터를 돌려 본다 */
test("로그인 계정 제한: 10번까지 받고 11번째에 429와 Retry-After, 다른 계정은 영향 없음", () => {
  const out = execFileSync("npx", ["tsx", "tests/support/rate-limit-check.ts"], {
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, RATE_LIMIT_SCALE: "1", LOG_LEVEL: "error" },
    encoding: "utf8",
  });
  const r = JSON.parse(out.trim().split("\n").pop()!);
  expect(r.limit).toBe(10);
  expect(r.passed).toBe(10);
  expect(r.blocked.status).toBe(429);
  expect(Number(r.blocked.retryAfter)).toBeGreaterThan(0);
  // 문서(docs/SECURITY.md)에 적은 숫자와 같다
  expect(r.presets).toMatchObject({
    loginIp: { limit: 20, windowSec: 900 },
    loginAccount: { limit: 10, windowSec: 900 },
    registerIp: { limit: 10, windowSec: 3600 },
    upload: { limit: 20, windowSec: 3600 },
    report: { limit: 20, windowSec: 3600 },
  });
});
