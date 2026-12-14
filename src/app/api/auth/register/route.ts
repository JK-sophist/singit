import { NextResponse } from "next/server";
import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { createSession, setSessionCookie } from "@/server/session";
import { registerSchema, registerUser, selfUser } from "@/server/users";

export const POST = api({}, async ({ req, ip }) => {
  await enforceRateLimit([RATE.registerGlobal(), RATE.registerIp(ip)]);
  const body = await readJson(req, registerSchema, 4096);
  const user = await registerUser(body);
  const { token, expiresAt } = await createSession(user.id);
  const res = NextResponse.json({ ok: true, data: { user: selfUser(user) } }, { status: 201 });
  setSessionCookie(res, req, token, expiresAt);
  return res;
});
