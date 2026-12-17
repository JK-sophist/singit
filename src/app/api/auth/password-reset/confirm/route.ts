import { after, NextResponse } from "next/server";
import { api, readJson } from "@/server/http";
import { mailEnabled } from "@/server/mail";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { confirmReset, resetConfirmSchema, sendPasswordChangedMail } from "@/server/services/account";
import { clearSessionCookie } from "@/server/session";

/** 메일 링크의 토큰으로 새 비밀번호 저장. 자동 로그인은 하지 않는다 */
export const POST = api({}, async ({ req, ip }) => {
  const body = await readJson(req, resetConfirmSchema, 4096);
  await enforceRateLimit([RATE.resetConfirmIp(ip)]);
  const email = await confirmReset(body);
  if (mailEnabled()) after(() => sendPasswordChangedMail(email));
  const res = NextResponse.json({ ok: true, data: null });
  clearSessionCookie(res, req);
  return res;
});
