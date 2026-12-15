import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * 검수 증거 화면 캡처 전용 설정(회귀 검사에 포함하지 않음).
 * 사용: SINGIT_DIST_DIR=.next-test npm run build 후 `npx playwright test -c playwright.capture.config.ts`
 * 검사용 서버·DB(TEST_DATABASE_URL)를 그대로 쓴다. 결과 PNG와 events.json은 CAPTURE_OUT(기본 docs/audit/phase2-fix/screens)에 남는다.
 */
export default defineConfig({
  ...base,
  reporter: [["list"]],
  projects: [{ name: "capture", testMatch: /capture\/.*\.capture\.ts/, use: { browserName: "chromium" } }],
});
