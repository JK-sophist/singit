import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { request, type FullConfig } from "@playwright/test";
import { startMailSink } from "./support/mail";
import { AUTH_DIR, DEMO_ACCOUNTS, demoEmail, demoPassword, testEnv } from "./support/env";

/**
 * 1) 검사용 DB를 비우고 시연 데이터를 넣는다(외부 주소 검사 시에는 DB를 건드리지 않는다).
 * 2) 시연 계정마다 한 번 로그인해 쿠키(storageState)를 저장한다. 로그인 요청 제한에 걸리지 않게 하려는 것.
 * 웹 서버는 globalSetup보다 먼저 뜬다.
 */
export default async function globalSetup(config: FullConfig) {
  const external = !!process.env.E2E_BASE_URL;
  if (!external) {
    execFileSync("npx", ["tsx", "scripts/reset-test-db.ts"], { stdio: "inherit", env: { ...process.env, ...testEnv() } });
  }
  const baseURL = config.projects[0].use.baseURL!;
  mkdirSync(AUTH_DIR, { recursive: true });
  for (const handle of DEMO_ACCOUNTS) {
    const ctx = await request.newContext({ baseURL });
    const me = await ctx.get("/api/auth/me");
    if (!me.ok()) throw new Error(`/api/auth/me ${me.status()}`);
    const { data } = await me.json();
    const res = await ctx.post("/api/auth/login", {
      data: { email: demoEmail(handle), password: demoPassword() },
      headers: { "x-csrf-token": data.csrfToken, origin: baseURL },
    });
    if (!res.ok()) throw new Error(`시연 계정 로그인 실패(${handle}): ${res.status()}`);
    await ctx.storageState({ path: `${AUTH_DIR}/${handle}.json` });
    await ctx.dispose();
  }
  // 돌려준 함수는 모든 검사가 끝난 뒤 실행된다
  return external ? undefined : await startMailSink();
}
