/**
 * 요청 제한(고정 창). 카운터는 DB(RateLimitBucket)에 둬서 재시작·여러 프로세스에도 같은 기준을 쓴다.
 * 초과하면 429와 Retry-After를 돌려준다.
 */
import { createHash } from "node:crypto";
import { db } from "./db";
import { env } from "./env";
import { ApiError } from "./errors";

export interface RateRule {
  /** 예: "login:ip:1.2.3.4" */
  key: string;
  limit: number;
  windowSec: number;
}

export async function enforceRateLimit(rules: RateRule[]): Promise<void> {
  const scale = env().RATE_LIMIT_SCALE;
  for (const rule of rules) {
    const now = Date.now();
    const windowMs = rule.windowSec * 1000;
    const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
    const rows = await db().$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimitBucket" ("key", "windowStart", "count") VALUES (${rule.key}, ${windowStart}, 1)
      ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
      RETURNING "count"`;
    const count = Number(rows[0]?.count ?? 0);
    if (count > Math.ceil(rule.limit * scale)) {
      const retry = Math.max(1, Math.ceil((windowStart.getTime() + windowMs - now) / 1000));
      throw new ApiError(429, "RATE_LIMITED", "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.", undefined, { "Retry-After": String(retry) });
    }
  }
  // 오래된 창 정리(가끔)
  if (Math.random() < 0.01) {
    await db().rateLimitBucket.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 2 * 86400_000) } } });
  }
}

/** 기본 규칙 모음. 숫자는 docs/SECURITY.md에 기록 */
export const RATE = {
  loginIp: (ip: string): RateRule => ({ key: `login:ip:${ip}`, limit: 20, windowSec: 900 }),
  loginAccount: (email: string): RateRule => ({ key: `login:acct:${email}`, limit: 10, windowSec: 900 }),
  loginGlobal: (): RateRule => ({ key: "login:all", limit: 600, windowSec: 900 }),
  registerIp: (ip: string): RateRule => ({ key: `register:ip:${ip}`, limit: 10, windowSec: 3600 }),
  registerGlobal: (): RateRule => ({ key: "register:all", limit: 200, windowSec: 3600 }),
  resetIp: (ip: string): RateRule => ({ key: `reset:ip:${ip}`, limit: 10, windowSec: 3600 }),
  /** 가입하지 않은 주소도 같은 기준. 주소 원문은 남기지 않는다 */
  resetAccount: (email: string): RateRule => ({ key: `reset:acct:${createHash("sha256").update(email).digest("hex")}`, limit: 5, windowSec: 3600 }),
  resetGlobal: (): RateRule => ({ key: "reset:all", limit: 200, windowSec: 3600 }),
  resetConfirmIp: (ip: string): RateRule => ({ key: `reset-confirm:ip:${ip}`, limit: 20, windowSec: 900 }),
  withdraw: (userId: string): RateRule => ({ key: `withdraw:${userId}`, limit: 5, windowSec: 900 }),
  upload: (userId: string): RateRule => ({ key: `upload:${userId}`, limit: 20, windowSec: 3600 }),
  cover: (userId: string): RateRule => ({ key: `cover:${userId}`, limit: 30, windowSec: 3600 }),
  report: (userId: string): RateRule => ({ key: `report:${userId}`, limit: 20, windowSec: 3600 }),
  write: (userId: string): RateRule => ({ key: `write:${userId}`, limit: 300, windowSec: 3600 }),
};
