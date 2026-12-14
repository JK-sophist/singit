import { existsSync } from "node:fs";

/** .env를 읽는다(이미 있는 환경변수가 우선). 값은 출력하지 않는다. */
export function loadDotEnv() {
  if (existsSync(".env")) process.loadEnvFile(".env");
}
loadDotEnv();

export const AUTH_DIR = ".run/e2e-auth";
/** 테스트가 쓰는 시연 계정. haneulsu: 창작자(곡 6개), haruum: 가창자, demoadmin: 운영자 */
export const DEMO_ACCOUNTS = ["haneulsu", "haruum", "dalmuri", "demoadmin"] as const;
export type DemoHandle = (typeof DEMO_ACCOUNTS)[number];
export const authState = (h: DemoHandle) => `${AUTH_DIR}/${h}.json`;
export const demoEmail = (h: string) => `${h}@demo.singit.local`;
export function demoPassword(): string {
  const p = process.env.SINGIT_DEMO_PASSWORD;
  if (!p) throw new Error("SINGIT_DEMO_PASSWORD가 없습니다(.env). bash scripts/setup.sh를 먼저 실행하세요.");
  return p;
}

/** E2E 서버·DB 초기화에 쓰는 환경. 검사용 DB와 저장소만 쓴다 */
export function testEnv(): Record<string, string> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL이 없습니다(.env). bash scripts/setup.sh를 먼저 실행하세요.");
  return {
    DATABASE_URL: url,
    STORAGE_LOCAL_DIR: "./var/uploads-test",
    SINGIT_DEMO_MODE: "true",
    COOKIE_SECURE: "false",
    RATE_LIMIT_SCALE: "20", // 검사는 한 IP에서 계정을 많이 만든다. 운영 숫자(배수 1)는 tests/unit/rate-limit.spec.ts가 따로 확인
    LOG_LEVEL: "error",
  };
}
