import { NextResponse } from "next/server";
import { api } from "@/server/http";
import { clearSessionCookie, destroySession } from "@/server/session";

export const POST = api({}, async ({ req, user }) => {
  if (user) await destroySession(user.sessionId);
  const res = NextResponse.json({ ok: true, data: null });
  clearSessionCookie(res, req);
  return res;
});
