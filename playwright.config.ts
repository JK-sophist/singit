import { defineConfig, devices } from "@playwright/test";

// 테스트 서버는 3100 포트를 써서 start.sh(3000)와 충돌하지 않게 한다.
// 사전 조건: npm run build (scripts/test.sh가 수행)
// E2E_BASE_URL을 주면 테스트 서버를 띄우지 않고 이미 실행 중인 주소(예: scripts/review.sh의 http://127.0.0.1:3001)를 검사한다.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const EXTERNAL = process.env.E2E_BASE_URL?.replace(/\/$/, "");

export default defineConfig({
  testDir: "./tests",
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
  ],
  webServer: EXTERNAL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
        timeout: 60_000,
      },
});
