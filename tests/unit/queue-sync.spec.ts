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
        await new Promise<void>((r, reject) => {
          hold.release = r;
          init.signal?.addEventListener("abort", () => reject(init.signal!.reason));
        });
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

/* ---------- 재검수 RV-01: 계정을 여러 번 오가도 같은 계정의 저장 순서를 지킨다 ---------- */
for (const oldA of ["성공", "실패"] as const) {
  for (const midB of ["성공", "실패"] as const) {
    test(`A→B→A: 옛 A 저장 ${oldA}, B 저장 ${midB} → 최신 A 예약은 옛 A가 끝난 뒤 저장되고 그 전에는 '저장 중'`, async () => {
      server.A = ["a0"];
      server.B = ["b0"];
      await login("A");
      const a = hold("A", oldA === "실패");
      store.getState().toggleQueue("a-old");
      await sleep(SETTLE);
      await logout();
      await login("B");
      const b = hold("B", midB === "실패");
      store.getState().toggleQueue("b-new");
      await sleep(SETTLE);
      b.release();
      await sleep(50);
      expect(server.B).toEqual(midB === "성공" ? ["b0", "b-new"] : ["b0"]);
      expect(store.getState().queueSync.status).toBe(midB === "성공" ? "idle" : "error");
      await logout();
      await login("A");
      store.getState().toggleQueue("a-new");
      expect(store.getState().queueSync.status).toBe("saving"); // 저장 타이머가 돌기 전에도 idle로 보이지 않는다
      await sleep(SETTLE);
      expect(writes.filter((w) => w.account === "A").map((w) => w.songIds)).toEqual([["a0", "a-old"]]);
      expect(store.getState().queueSync.status).toBe("saving");
      a.release();
      await sleep(SETTLE);
      expect(writes.filter((w) => w.account === "A").map((w) => w.songIds)).toEqual([["a0", "a-old"], ["a0", "a-new"]]);
      expect(server.A).toEqual(["a0", "a-new"]);
      expect(store.getState().queue).toEqual(["a0", "a-new"]);
      expect(store.getState().queueSync).toEqual({ status: "idle", message: null, saved: ["a0", "a-new"] });
    });
  }
}

test("A→B→A→B: 두 계정 모두 옛 저장이 남아 있어도 B의 최신 예약은 옛 B 요청만 기다리고, 늦은 A가 B를 바꾸지 않는다", async () => {
  server.A = ["a0"];
  server.B = ["b0"];
  await login("A");
  const a = hold("A");
  store.getState().toggleQueue("a-old");
  await sleep(SETTLE);
  await logout();
  await login("B");
  const b = hold("B");
  store.getState().toggleQueue("b-old");
  await sleep(SETTLE);
  await logout();
  await login("A");
  store.getState().toggleQueue("a-waiting"); // 옛 A를 기다리다 로그아웃: 보내지 않는다
  await sleep(SETTLE);
  await logout();
  await login("B");
  store.getState().toggleQueue("b-new");
  await sleep(SETTLE);
  expect(writes).toHaveLength(2);
  b.release();
  await sleep(SETTLE);
  expect(server.B).toEqual(["b0", "b-new"]);
  a.release();
  await sleep(SETTLE);
  expect(server).toEqual({ A: ["a0", "a-old"], B: ["b0", "b-new"] });
  expect(store.getState().queue).toEqual(["b0", "b-new"]);
  expect(store.getState().queueSync.status).toBe("idle");
});

test("A→B→A에서 새로 바꾼 것이 없으면, 옛 A 저장이 늦게 반영된 뒤 서버 목록을 다시 읽어 화면과 맞춘다", async () => {
  server.A = ["a0"];
  await login("A");
  const a = hold("A");
  store.getState().toggleQueue("a-old");
  await sleep(SETTLE);
  await logout();
  await login("B");
  store.getState().toggleQueue("b-new");
  await sleep(SETTLE);
  await logout();
  await login("A");
  expect(store.getState().queue).toEqual(["a0"]);
  a.release();
  await sleep(SETTLE);
  expect(server.A).toEqual(["a0", "a-old"]);
  expect(store.getState().queue).toEqual(["a0", "a-old"]);
  expect(store.getState().queueSync).toEqual({ status: "idle", message: null, saved: ["a0", "a-old"] });
});

test("옛 A 저장이 반영된 뒤 새 저장이 실패하면, 되돌리기는 옛 화면 값이 아니라 서버의 실제 목록으로 돌아간다", async () => {
  server.A = ["a0"];
  await login("A");
  const a = hold("A");
  store.getState().toggleQueue("a-old");
  await sleep(SETTLE);
  await logout();
  await login("A");
  store.getState().toggleQueue("a-new");
  await sleep(SETTLE);
  const second = hold("A", true); // 기다리던 새 저장이 실패한다
  a.release();
  await sleep(50);
  second.release();
  await sleep(50);
  expect(store.getState().queueSync.status).toBe("error");
  store.getState().revertQueue();
  await sleep(50);
  expect(store.getState().queue).toEqual(["a0", "a-old"]);
  expect(store.getState().queueSync.status).toBe("idle");
});

test("응답이 오지 않는 옛 저장은 시간 제한 뒤 끝난 것으로 보고 최신 예약을 보낸다(Phase 3: '저장 중'에 갇히지 않음)", async () => {
  const real = AbortSignal.timeout;
  const asked: number[] = [];
  AbortSignal.timeout = (ms) => {
    asked.push(ms);
    return real.call(AbortSignal, 1500); // 30초를 기다리지 않는다
  };
  try {
    server.A = ["a0"];
    await login("A");
    hold("A"); // 끝까지 응답하지 않는다
    store.getState().toggleQueue("a-old");
    await sleep(SETTLE);
    await logout();
    await login("A");
    store.getState().toggleQueue("a-new");
    await sleep(SETTLE);
    expect(store.getState().queueSync.status).toBe("saving");
    expect(writes).toHaveLength(1);
    await sleep(1500);
    expect(server.A).toEqual(["a0", "a-new"]);
    expect(store.getState().queueSync).toEqual({ status: "idle", message: null, saved: ["a0", "a-new"] });
    expect(asked[0]).toBe(30_000);
  } finally {
    AbortSignal.timeout = real;
  }
});
