import { after } from "next/server";
import { api, readJson } from "@/server/http";
import { log } from "@/server/log";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { assertMailReady, resetRequestSchema, sendResetMail } from "@/server/services/account";

/** 재설정 메일 요청. 가입된 주소인지와 관계없이 같은 응답을 준다 */
export const POST = api({}, async ({ req, ip, requestId }) => {
  const body = await readJson(req, resetRequestSchema, 4096);
  assertMailReady();
  await enforceRateLimit([RATE.resetGlobal(), RATE.resetIp(ip), RATE.resetAccount(body.email)]);
  after(() => sendResetMail(body.email).catch((e) => log.error("password-reset.failed", { requestId, name: (e as Error)?.name })));
  return null;
});
