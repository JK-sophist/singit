import { NextResponse } from "next/server";
import { writeAudit } from "@/server/audit";
import { api, readJson } from "@/server/http";
import { log, maskEmail } from "@/server/log";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { createSession, setSessionCookie } from "@/server/session";
import { authenticate, loginSchema, selfUser } from "@/server/users";

export const POST = api({}, async ({ req, ip }) => {
  const body = await readJson(req, loginSchema, 4096);
  await enforceRateLimit([RATE.loginGlobal(), RATE.loginIp(ip), RATE.loginAccount(body.email)]);
  let user;
  try {
    user = await authenticate(body.email, body.password);
  } catch (e) {
    log.warn("auth.login.failed", { email: maskEmail(body.email) });
    throw e;
  }
  const { token, expiresAt } = await createSession(user.id);
  if (user.role === "ADMIN") {
    await writeAudit({ actor: { ...selfUser(user), sessionId: "" }, action: "auth.login", targetType: "user", targetId: user.id });
  }
  const res = NextResponse.json({ ok: true, data: { user: selfUser(user) } });
  setSessionCookie(res, req, token, expiresAt);
  return res;
});
