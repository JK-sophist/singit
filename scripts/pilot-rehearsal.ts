/**
 * 실증 구성 리허설(이 컴퓨터의 https://localhost 에만). 계정·곡을 실제로 만들므로 공개 서버에는 실행되지 않는다.
 *   npx tsx scripts/pilot-rehearsal.ts create 8443   가입 → 업로드 → 비공개 확인 → 운영자 확인 → 공개 재생
 *   npx tsx scripts/pilot-rehearsal.ts verify 8443   재시작·복구 뒤 같은 계정·곡·음원이 그대로인지
 *   npx tsx scripts/pilot-rehearsal.ts limits 8443   IP 요청 제한을 헤더 조작으로 피할 수 없는지, 큰 본문 거부(마지막에 실행: 15분간 로그인 막힘)
 * 환경변수 REHEARSAL_PASSWORD(검사 계정·운영자 공통). 상태는 .run/pilot-rehearsal.json(비밀번호 없음)
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { LEGAL_VERSION } from "../src/content/legal";
import { request, type APIRequestContext } from "@playwright/test";

const [cmd, port = "8443"] = process.argv.slice(2);
assert.match(port, /^\d+$/);
const base = `https://localhost:${port}`;
const STATE = ".run/pilot-rehearsal.json";
const password = process.env.REHEARSAL_PASSWORD ?? "";
assert.ok(password.length >= 12, "REHEARSAL_PASSWORD(12자 이상)가 필요합니다");
const ok = (m: string) => console.log(`[통과] ${m}`);

async function client(headers: Record<string, string> = {}) {
  const ctx = await request.newContext({ baseURL: base, ignoreHTTPSErrors: true, extraHTTPHeaders: { origin: base, ...headers } });
  const csrf = (await (await ctx.get("/api/auth/me")).json()).data.csrfToken as string;
  return { ctx, post: (p: string, data: unknown) => ctx.post(p, { data, headers: { "x-csrf-token": csrf } }), csrf };
}
async function login(email: string) {
  const c = await client();
  const r = await c.post("/api/auth/login", { email, password });
  assert.equal(r.status(), 200, `로그인 ${r.status()}`);
  return c;
}
const sha = async (ctx: APIRequestContext, url: string) => createHash("sha256").update(await (await ctx.get(url)).body()).digest("hex");

async function main() {
  if (cmd === "create") {
    const anon = await client();
    const home = await (await anon.ctx.get("/")).text();
    assert.ok(!home.includes(">DEMO<"));
    assert.equal((await (await anon.ctx.get("/api/auth/me")).json()).data.demoMode, false);
    ok("시연 모드 꺼짐(시연 데이터 유무는 pilot.sh check가 DB에서 확인)");
    const h = `pilot_${randomBytes(4).toString("hex")}`;
    const u = await client();
    const reg = await u.post("/api/auth/register", { email: `${h}@example.test`, password, handle: h, name: "리허설", agreeTerms: true, agreePrivacy: true, legalVersion: LEGAL_VERSION });
    assert.equal(reg.status(), 201);
    const cookies = reg.headersArray().filter((x) => x.name.toLowerCase() === "set-cookie" && x.value.startsWith("singit_session"));
    assert.ok(cookies.length === 1 && /Secure/i.test(cookies[0].value) && /HttpOnly/i.test(cookies[0].value));
    ok("가입, 세션 쿠키 Secure·HttpOnly");
    const mp3 = Buffer.concat([readFileSync("demo/media/tone-1005.mp3"), randomBytes(32)]);
    const mr = Buffer.concat([readFileSync("demo/media/tone-1006.mp3"), randomBytes(32)]);
    const up = await u.ctx.post("/api/songs", {
      headers: { "x-csrf-token": u.csrf },
      multipart: { title: "리허설 곡", genre: "발라드", voice: "목소리 무관", bpm: "80", lyrics: "첫 줄", lyricLine: "", origin: "original", aiTool: "", aiPlan: "", licenseNote: "직접 작사·작곡", coverOpen: "true", rightsAgree: "true", audio: { name: "song.mp3", mimeType: "audio/mpeg", buffer: mp3 }, mr: { name: "mr.mp3", mimeType: "audio/mpeg", buffer: mr } },
    });
    assert.equal(up.status(), 201, await up.text());
    const song = (await up.json()).data as { id: string; mrUrl: string; integrity: { sha256: string } };
    assert.equal(song.integrity.sha256, createHash("sha256").update(mp3).digest("hex"));
    assert.equal((await anon.ctx.get(`/api/songs/${song.id}`)).status(), 404);
    ok("업로드(ffprobe·저장소 동작), 권리 확인 전 비공개");
    const admin = await login(process.env.REHEARSAL_ADMIN_EMAIL ?? "pilot-admin@example.test");
    assert.equal((await admin.post(`/api/admin/songs/${song.id}/rights`, { to: "confirmed", reason: "", mrId: song.mrUrl.split("/").pop() })).status(), 200);
    const pub = (await (await anon.ctx.get(`/api/songs/${song.id}`)).json()).data.songs[0];
    assert.equal(await sha(anon.ctx, pub.audioUrl), song.integrity.sha256);
    const part = await anon.ctx.get(pub.audioUrl, { headers: { range: "bytes=0-99" } });
    assert.equal(part.status(), 206);
    ok("운영자 확인 뒤 공개, 프록시를 거친 음원이 원본과 같음(Range 206)");
    writeFileSync(STATE, JSON.stringify({ email: `${h}@example.test`, songId: song.id, sha256: song.integrity.sha256 }));
  } else if (cmd === "verify") {
    const s = JSON.parse(readFileSync(STATE, "utf8"));
    const u = await login(s.email);
    const song = (await (await u.ctx.get(`/api/songs/${s.songId}`)).json()).data.songs[0];
    assert.equal(await sha(u.ctx, song.audioUrl), s.sha256);
    ok("같은 계정으로 로그인되고 곡·음원이 그대로");
  } else if (cmd === "limits") {
    const seen: number[] = [];
    for (let i = 0; i < 25; i++) {
      // 요청마다 다른 주소인 척한다. 계정도 매번 달라 계정 제한에는 걸리지 않는다
      const c = await client({ "x-forwarded-for": `203.0.113.${i + 1}`, "x-real-ip": `203.0.113.${i + 1}` });
      seen.push((await c.post("/api/auth/login", { email: `nobody${i}@example.test`, password: "wrong-password-1" })).status());
      await c.ctx.dispose();
    }
    assert.ok(seen.includes(429), `X-Forwarded-For 위조로 IP 제한을 피했습니다: ${seen}`);
    ok(`X-Forwarded-For를 바꿔도 IP 제한 적용(${seen.indexOf(429) + 1}번째에 429)`);
    const c = await client();
    const big = await c.ctx.post("/api/songs", { headers: { "x-csrf-token": c.csrf, "content-type": "application/octet-stream" }, data: Buffer.alloc(65 * 1024 * 1024) }).then((r) => r.status(), () => "연결 끊김");
    assert.ok(big === 413 || big === 401 || big === "연결 끊김", String(big));
    ok(`비로그인 65MB 본문을 받지 않음(${big})`);
  } else throw new Error("create | verify | limits");
}
main().catch((e) => {
  console.error(`[실패] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
