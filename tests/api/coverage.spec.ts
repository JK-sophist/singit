import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { asDemo, client, newUser } from "../support/api";

/**
 * 모든 API 라우트를 소스에서 찾아 공통 보호를 확인한다. 새 라우트를 추가하면 자동으로 검사 대상이 된다.
 * 로그인 없이 열어도 되는 라우트는 아래 목록에 이유와 함께 명시해야만 통과한다.
 */
const PUBLIC: Record<string, string> = {
  "GET /api/health": "상태 확인",
  "GET /api/catalog": "공개 곡 목록",
  "GET /api/songs": "공개 검색",
  "GET /api/songs/[id]": "공개 곡(비공개 곡은 404)",
  "GET /api/challenges/[id]": "공개 챌린지(작성 중은 404)",
  "GET /api/users/[handle]": "공개 프로필",
  "GET /api/media/[id]": "공개 곡 음원(비공개는 404)",
  "GET /api/auth/me": "로그인 상태·CSRF 토큰",
  "POST /api/auth/login": "로그인",
  "POST /api/auth/register": "회원가입",
  "POST /api/auth/password-reset/request": "비밀번호를 잊은 사람은 로그인할 수 없다(가입 여부는 알리지 않음)",
  "POST /api/auth/password-reset/confirm": "메일 링크의 일회용 토큰으로 확인",
  "POST /api/auth/logout": "로그아웃",
};

const ROOT = path.join(process.cwd(), "src/app/api");
const routes = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith("route.ts"))
  .flatMap((f) => {
    const url = "/api/" + path.dirname(f).split(path.sep).join("/");
    return [...readFileSync(path.join(ROOT, f), "utf8").matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => ({ method: m[1], url, key: `${m[1]} ${url}` }));
  });
/** 동적 자리에는 형식은 맞지만 없는 ID를 넣는다: 데이터를 바꾸지 않는다 */
const concrete = (u: string) => u.replace(/\[[^\]]+\]/g, "nosuchid000");

test("라우트 목록을 실제로 찾았고, 공개 목록에 없는 주소가 적혀 있지 않다", () => {
  expect(routes.length).toBeGreaterThanOrEqual(44);
  expect(Object.keys(PUBLIC).filter((k) => !routes.some((r) => r.key === k))).toEqual([]);
});

test("변경 요청은 모든 라우트에서 CSRF 토큰이 없으면 403", async () => {
  const admin = await asDemo("demoadmin"); // 권한이 있어도 CSRF는 막혀야 한다
  for (const r of routes.filter((x) => x.method !== "GET")) {
    const res = await admin.ctx.fetch(concrete(r.url), { method: r.method, data: {} });
    expect(res.status(), r.key).toBe(403);
    expect((await res.json()).error.code, r.key).toBe("CSRF");
  }
});

test("공개 목록 밖의 모든 라우트는 비로그인 401, 운영자 라우트는 일반 회원 403", async () => {
  const anon = await client();
  const user = (await newUser("훑기")).api;
  for (const r of routes) {
    if (PUBLIC[r.key]) continue;
    const res = await anon.ctx.fetch(concrete(r.url), { method: r.method, data: r.method === "GET" ? undefined : {}, headers: { "x-csrf-token": anon.csrf } });
    expect(res.status(), `비로그인 ${r.key}`).toBe(401);
    if (r.url.startsWith("/api/admin/")) {
      const u = await user.ctx.fetch(concrete(r.url), { method: r.method, data: r.method === "GET" ? undefined : {}, headers: { "x-csrf-token": user.csrf } });
      expect(u.status(), `일반 회원 ${r.key}`).toBe(403);
    }
  }
});

test("어떤 라우트도 잘못된 입력에 500을 내지 않고, 오류에 내부 정보가 없다", async () => {
  const admin = await asDemo("demoadmin");
  const junk: unknown[] = [{}, [], { id: { $ne: null }, songIds: "x", reason: 1, to: ["a"], agree: "true" }, null];
  for (const r of routes) {
    if (r.url === "/api/auth/logout") continue; // 다른 테스트가 쓰는 운영자 세션을 끊지 않는다
    const bodies = r.method === "GET" ? [undefined] : junk;
    for (const data of bodies) {
      const q = r.method === "GET" ? `?q=${encodeURIComponent("%_\\'\"<>")}&limit=-1&cursor=zz&page=abc&status[]=1` : "";
      const res = await admin.ctx.fetch(concrete(r.url) + q, {
        method: r.method,
        data: data === undefined ? undefined : JSON.stringify(data),
        headers: { "x-csrf-token": admin.csrf, "content-type": "application/json" },
      });
      const text = await res.text();
      expect(res.status(), `${r.key} ${JSON.stringify(data)} → ${text.slice(0, 200)}`).toBeLessThan(500);
      expect(text, r.key).not.toMatch(/prisma|postgres|node_modules|at \w+ \(/i);
      expect(res.headers()["x-request-id"], r.key).toBeTruthy();
    }
  }
});
