/**
 * 예약 저장 동기화(store.ts flushQueue) — 계정 전환·재로그인 중 늦은 응답 (Codex 검증 V-01).
 * 실제 zustand 스토어에 모의 HTTP를 붙인다(서버·DB 없음). 재현 원본: docs/audit/phase2-fix/codex-queue-repro.ts
 * 스토어는 모듈 하나를 공유하므로 순서대로 실행한다. 각 시나리오는 로그아웃으로 시작한다.
 */
import { expect, test } from "@playwright/test";

type Me = { id: string; name: string; role: "USER" };
type Hold = { release: () => void; fail: boolean; lateCookie?: boolean };

const server: Record<string, string[]> = {};
const writes: { account: string; songIds: string[] }[] = [];
/** 요청을 보낸 '세션'의 계정(쿠키 역할). 요청 시점에 정해진다 */
let account = "";
/** 다음 PUT을 붙잡아 둘지: 계정별로 한 번 */
const holdNext = new Map<string, Hold>();

function install() {
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  Object.assign(globalThis, { window: { localStorage: storage }, document: { cookie: "singit_csrf=test" } });
  globalThis.fetch = (async (path: string, init: RequestInit = {}) => {
    let owner = account;
    if (path === "/api/catalog") return Response.json({ ok: true, data: { songs: [], covers: [], challenges: [], users: [] } });
    if (path === "/api/me/notifications") return Response.json({ ok: true, data: [] });
    if (path === "/api/me/queue" && init.method === "PUT") {
      const { songIds, ownerId } = JSON.parse(String(init.body)) as { songIds: string[]; ownerId?: string };
      writes.push({ account: owner, songIds });
      const hold = holdNext.get(owner);
      if (hold) {
        holdNext.delete(owner);
        await new Promise<void>((r) => (hold.release = r));
        if (hold.lateCookie) owner = account; // 쿠키가 실제로 보낼 때 붙는 경우: 지금 세션으로 도착
        if (hold.fail) return Response.json({ ok: false, error: { code: "INTERNAL", message: "검사용 실패" } }, { status: 500 });
      }
      // 실제 서버(src/app/api/me/queue/route.ts)와 같은 규칙: 보낸 화면의 계정과 세션 계정이 다르면 409
      if (ownerId !== undefined && ownerId !== owner) return Response.json({ ok: false, error: { code: "OWNER_MISMATCH", message: "x" } }, { status: 409 });
      server[owner] = songIds; // 서버는 도착(처리) 순서대로 마지막 값을 저장한다
      return Response.json({ ok: true, data: { songIds } });
    }
    if (path === "/api/me/queue") return Response.json({ ok: true, data: { songIds: server[owner] ?? [] } });
    throw new Error(`예상하지 못한 요청 ${path}`);
  }) as typeof fetch;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const me = (id: string): Me => ({ id, name: id, role: "USER" });
/** 저장 타이머(250ms)가 돌고 요청이 나갈 시간 */
const SETTLE = 400;

test.describe.configure({ mode: "serial" });

let store: typeof import("../../src/lib/store").useStore;
test.beforeAll(async () => {
  install();
  store = (await import("../../src/lib/store")).useStore;
});
test.beforeEach(async () => {
  await store.getState().setMe(null);
  for (const k of Object.keys(server)) delete server[k];
  writes.length = 0;
  holdNext.clear();
});

async function login(id: string) {
  account = id;
  await store.getState().setMe(me(id) as never);
}
async function logout() {
  await store.getState().setMe(null);
  account = "";
}
function hold(id: string, fail = false): Hold {
  const h: Hold = { release: () => {}, fail };
  holdNext.set(id, h);
  return h;
}

for (const outcome of ["성공", "실패"] as const) {
  test(`A 저장이 늦게 ${outcome}하는 동안 B로 바꿔 예약하면 B의 예약이 저장되고, A 응답은 B 화면을 바꾸지 않는다`, async () => {
    await login("A");
    const a = hold("A", outcome === "실패");
    store.getState().toggleQueue("song-A");
    await sleep(SETTLE);
    expect(writes).toEqual([{ account: "A", songIds: ["song-A"] }]);

    await logout();
    await login("B");
    store.getState().toggleQueue("song-B");
    await sleep(SETTLE); // A 요청이 아직 끝나지 않은 동안 B 저장 타이머가 돈다
    expect(server.B).toEqual(["song-B"]);
    a.release();
    await sleep(SETTLE);

    const s = store.getState();
    expect(s.queue).toEqual(["song-B"]);
    expect(server.B).toEqual(["song-B"]);
    expect(s.queueSync).toEqual({ status: "idle", message: null, saved: ["song-B"] });
    expect(server.A ?? []).toEqual(outcome === "성공" ? ["song-A"] : []);
  });
}

test("같은 계정 재로그인: 이전 세션의 늦은 저장이 새 세션의 저장을 덮지 않는다(새 저장은 이전 요청이 끝난 뒤 보낸다)", async () => {
  await login("A");
  const old = hold("A");
  store.getState().toggleQueue("song-1");
  await sleep(SETTLE);
  await logout();
  await login("A"); // 서버는 아직 이전 저장을 처리하지 않았다: []
  store.getState().toggleQueue("song-2");
  await sleep(SETTLE);
  // 이전 요청이 끝나기 전에는 새 요청을 보내지 않는다(서버 도착 순서 보장)
  expect(writes).toEqual([{ account: "A", songIds: ["song-1"] }]);
  expect(store.getState().queueSync.status).toBe("saving");
  old.release();
  await sleep(SETTLE);
  expect(writes.map((w) => w.songIds)).toEqual([["song-1"], ["song-2"]]);
  expect(server.A).toEqual(["song-2"]);
  expect(store.getState().queue).toEqual(["song-2"]);
  expect(store.getState().queueSync.status).toBe("idle");
});

test("B 저장이 실패하면 A의 늦은 응답과 상관없이 B 화면에 실패가 남는다", async () => {
  await login("A");
  const a = hold("A");
  store.getState().toggleQueue("song-A");
  await sleep(SETTLE);
  await logout();
  await login("B");
  const b = hold("B", true);
  store.getState().toggleQueue("song-B");
  await sleep(SETTLE);
  a.release();
  await sleep(50);
  b.release();
  await sleep(SETTLE);
  const s = store.getState();
  expect(s.queueSync.status).toBe("error");
  expect(s.queueSync.message).toContain("서버 문제로");
  expect(s.queue).toEqual(["song-B"]);
  expect(server.B ?? []).toEqual([]);
});

test("A의 붙잡힌 요청이 B 세션으로 도착해도(쿠키를 보낼 때 붙이는 경우) 서버가 거부해 B 목록이 바뀌지 않는다", async () => {
  await login("A");
  const a = hold("A");
  a.lateCookie = true;
  store.getState().toggleQueue("song-A");
  await sleep(SETTLE);
  await logout();
  server.B = ["song-B0"];
  await login("B");
  store.getState().toggleQueue("song-B");
  await sleep(SETTLE);
  expect(server.B).toEqual(["song-B0", "song-B"]);
  a.release();
  await sleep(SETTLE);
  expect(server.B).toEqual(["song-B0", "song-B"]);
  expect(store.getState().queue).toEqual(["song-B0", "song-B"]);
  expect(store.getState().queueSync.status).toBe("idle");
});
