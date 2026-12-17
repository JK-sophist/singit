import { NextResponse } from "next/server";
import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { withdraw, withdrawSchema } from "@/server/services/account";
import { clearSessionCookie } from "@/server/session";

/** 회원 탈퇴. 비밀번호를 다시 확인한다. 되돌릴 수 없다 */
export const POST = api({ auth: "user" }, async ({ req, user }) => {
  const body = await readJson(req, withdrawSchema, 4096);
  await enforceRateLimit([RATE.withdraw(user.id)]);
  await withdraw(user, body.password);
  const res = NextResponse.json({ ok: true, data: null });
  clearSessionCookie(res, req);
  return res;
});
