import { defineConfig, devices } from "@playwright/test";
import { testEnv } from "./tests/support/env";

// 테스트 서버는 3100 포트를 써서 start.sh(3000)와 충돌하지 않게 한다.
// 사전 조건: npm run build (scripts/test.sh가 수행), DB 실행(bash scripts/db.sh up)
// 테스트 서버는 검사용 DB(TEST_DATABASE_URL)와 저장소(var/uploads-test)만 쓴다. globalSetup이 매번 비우고 시연 데이터를 넣는다.
// E2E_BASE_URL을 주면 테스트 서버를 띄우지 않고 이미 실행 중인 주소(예: scripts/review.sh의 http://127.0.0.1:3001)를 검사한다.
// 이때 DB는 초기화하지 않는다(그 서버의 DB 데이터를 지우지 않기 위해).
const PORT = Number(process.env.E2E_PORT ?? 3100);
const EXTERNAL = process.env.E2E_BASE_URL?.replace(/\/$/, "");

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: EXTERNAL ?? `http://localhost:${PORT}`,
    locale: "ko-KR",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "unit", testMatch: /unit\/.*\.spec\.ts/ },
    { name: "api", testMatch: /api\/.*\.spec\.ts/ },
    {
      name: "mobile-390",
      testMatch: /e2e\/.*\.spec\.ts/,
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, browserName: "chromium" },
    },
    {
      name: "pc-1440",
      testMatch: /e2e\/(home|responsive)\.spec\.ts/,
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    // 다른 엔진: E2E_BROWSERS=all(설치·실행은 scripts/test-browsers.sh). 기본 검사에는 넣지 않는다
    ...(process.env.E2E_BROWSERS === "all"
      ? [
          { name: "firefox", testMatch: /e2e\/.*\.spec\.ts/, use: { browserName: "firefox" as const, viewport: { width: 390, height: 844 }, hasTouch: true } },
          { name: "webkit", testMatch: /e2e\/.*\.spec\.ts/, use: { ...devices["iPhone 14"], browserName: "webkit" as const, launchOptions: { executablePath: process.env.E2E_WEBKIT_PATH } } },
        ]
      : []),
  ],
  webServer: EXTERNAL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
        timeout: 60_000,
        env: testEnv(),
      },
});
