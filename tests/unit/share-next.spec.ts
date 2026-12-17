import { expect, test } from "@playwright/test";
import { shareNext } from "../../src/server/share-next";

const tick = () => new Promise((r) => setTimeout(r, 5));

test("동시 요청은 실행을 나눠 쓰되, 시작한 뒤에 바뀐 값을 놓치지 않는다", async () => {
  let value = 1;
  let runs = 0;
  const get = shareNext(async () => {
    runs++;
    const seen = value; // 시작할 때의 값을 읽는다
    await tick();
    return seen;
  });
  const first = get();
  value = 2; // 첫 실행이 시작된 뒤 저장
  const later = Array.from({ length: 50 }, get);
  expect(await first).toBe(1);
  expect(new Set(await Promise.all(later))).toEqual(new Set([2]));
  expect(runs).toBe(2);
  value = 3;
  expect(await get()).toBe(3);
});

test("실행이 실패하면 기다리던 요청만 실패하고 다음 요청은 다시 시도한다", async () => {
  let fail = true;
  const get = shareNext(async () => {
    await tick();
    if (fail) throw new Error("x");
    return "ok";
  });
  const r = await Promise.allSettled([get(), get(), get()]);
  expect(r.map((x) => x.status)).toEqual(["rejected", "rejected", "rejected"]);
  fail = false;
  expect(await get()).toBe("ok");
  expect(await Promise.all([get(), get()])).toEqual(["ok", "ok"]);
});
