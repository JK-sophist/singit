import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { api } from "@/server/http";
import { mailEnabled } from "@/server/mail";
import { ensureCsrfCookie } from "@/server/session";
import { selfUser } from "@/server/users";

/** 현재 로그인 사용자, CSRF 토큰, 시연 모드·메일 등록 여부. 화면이 처음 열릴 때 부른다. */
export const GET = api({}, async ({ req, user }) => {
  const res = NextResponse.json({ ok: true });
  const csrfToken = ensureCsrfCookie(res, req);
  const out = NextResponse.json({ ok: true, data: { user: user ? selfUser(user) : null, csrfToken, demoMode: env().SINGIT_DEMO_MODE, mailReady: mailEnabled() } });
  for (const c of res.cookies.getAll()) out.cookies.set(c);
  return out;
});
