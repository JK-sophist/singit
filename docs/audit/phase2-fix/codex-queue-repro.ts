// Run from repository root: npx tsx docs/audit/phase2-fix/codex-queue-repro.ts
// Real Zustand store + mocked transport; no server/DB writes.
import assert from "node:assert/strict";

async function main() {
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  Object.assign(globalThis, { window: { localStorage: storage }, document: { cookie: "singit_csrf=test" } });
  let account = "A";
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  const writes: { account: string; songIds: string[] }[] = [];
  const server: Record<string, string[]> = { A: [], B: [] };
  globalThis.fetch = (async (path: string, init: RequestInit = {}) => {
    let data: unknown;
    if (path === "/api/catalog") data = { songs: [], covers: [], challenges: [], users: [] };
    else if (path === "/api/me/notifications") data = [];
    else if (path === "/api/me/queue" && init.method === "PUT") {
      const owner = account;
      const { songIds } = JSON.parse(String(init.body));
      writes.push({ account: owner, songIds });
      if (owner === "A") await held;
      server[owner] = songIds;
      data = { songIds };
    } else if (path === "/api/me/queue") data = { songIds: server[account] };
    else throw new Error(`Unexpected URL ${path}`);
    return Response.json({ ok: true, data });
  }) as typeof fetch;
  const { useStore } = await import("../../../src/lib/store");
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const user = (id: string) => ({ id, name: id, role: "USER" }) as Parameters<ReturnType<typeof useStore.getState>["setMe"]>[0];
  await useStore.getState().setMe(user("A"));
  useStore.getState().toggleQueue("song-A");
  await sleep(350);
  assert.equal(writes.length, 1);
  await useStore.getState().setMe(null);
  account = "B";
  await useStore.getState().setMe(user("B"));
  useStore.getState().toggleQueue("song-B");
  await sleep(350); // B's save timer fires while A is in flight.
  release();
  await sleep(600);
  const state = useStore.getState();
  const result = { writes, server, screen: state.queue, sync: state.queueSync.status };
  console.log(JSON.stringify(result, null, 2));
  assert.deepEqual(state.queue, ["song-B"]);
  assert.deepEqual(server.B, []);
  assert.equal(state.queueSync.status, "idle");
  assert.equal(writes.length, 1);
  console.log("REPRODUCED: B's new queue is unsaved with idle status after A finishes.");
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
