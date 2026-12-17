import type { Browser, Locator, Page, Route } from "@playwright/test";
import { addCover, asDemo, loginAs, newUser, publicSong, youtubeUrl, type TestUser } from "../support/api";
import { dbQuery, insertPublicSongs } from "../support/db";
import { expect, test } from "./fixtures";

/**
 * Phase 2 독립 검수(docs/audit/CODEX_PHASE2_AUDIT.md) 회귀 — 실제 브라우저.
 * P2-03 예약 저장 실패·응답 순서, P2-01 남은 제재 안내, P2-02 미동의 차단·동의 기록, P2-04 페이지 경계.
 */
const v = (l: Locator) => l.filter({ visible: true });
const QUEUE = /\/api\/me\/queue$/;

async function savedQueue(u: TestUser) {
  return (await u.api.get<{ songIds: string[] }>("/api/me/queue")).songIds;
}
async function userWithQueue(ids: string[]) {
  const u = await newUser("예약");
  await u.api.post("/api/me/queue", { songIds: ids }, "PUT");
  return u;
}
/** 로그인 계정의 서버 예약 목록을 다 불러올 때까지 기다리며 이동 */
async function gotoLoaded(page: Page, path: string) {
  const loaded = page.waitForResponse((r) => QUEUE.test(r.url()) && r.request().method() === "GET");
  await page.goto(path);
  await loaded;
}
/** 새 브라우저(다른 컨텍스트)에서 같은 계정으로 열면 예약이 n곡으로 보인다 */
async function expectQueueInNewBrowser(browser: Browser, u: TestUser, n: number) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await loginAs(p, u);
  await gotoLoaded(p, "/");
  await expect(v(p.getByTestId("open-queue"))).toHaveText(`예약 ${n}곡`);
  await expect(v(p.getByTestId("queue-sync-dock"))).toHaveCount(0);
  await ctx.close();
}

test.describe("P2-03 예약 저장 실패를 숨기지 않는다", () => {
  const kinds = [
    { name: "네트워크 오류", fail: (r: Route) => r.abort("failed"), text: "인터넷 연결을 확인" },
    { name: "401", status: 401, code: "UNAUTHORIZED", text: "로그인이 끝나" },
    { name: "429", status: 429, code: "RATE_LIMITED", text: "요청이 많아" },
    { name: "500", status: 500, code: "INTERNAL", text: "서버 문제로" },
  ] as const;
  for (const k of kinds) {
    test(`저장된 2곡 + 세 번째 예약 → PUT ${k.name} → 저장 안 됨 안내 → 다시 시도 → 새 브라우저에서도 3곡`, async ({ page, browser, expectFailure }) => {
      expectFailure(QUEUE);
      const u = await userWithQueue(["s1005", "s1008"]);
      await loginAs(page, u);
      await page.route("**/api/me/queue", (route) => {
        if (route.request().method() !== "PUT") return route.continue();
        if ("fail" in k) return k.fail(route);
        return route.fulfill({ status: k.status, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: k.code, message: "검사용 실패" } }) });
      });
      await gotoLoaded(page, "/songs/s1009");
      await v(page.getByRole("button", { name: "예약하기" })).click();
      const notice = v(page.getByTestId("queue-sync-dock"));
      await expect(notice).toBeVisible();
      await expect(notice).toContainText(k.text);
      await expect(notice).toContainText("지금 보이는 예약 목록은 아직 저장되지 않았어요.");
      if (k.name === "401") await expect(notice.getByRole("link", { name: "다시 로그인" })).toBeVisible();
      expect(await savedQueue(u)).toEqual(["s1005", "s1008"]);

      await page.unroute("**/api/me/queue");
      const put = page.waitForResponse((r) => QUEUE.test(r.url()) && r.request().method() === "PUT");
      await notice.getByTestId("queue-retry-dock").click();
      expect((await put).status()).toBe(200);
      await expect(v(page.getByTestId("queue-sync-dock"))).toHaveCount(0);
      expect(await savedQueue(u)).toEqual(["s1005", "s1008", "s1009"]);
      await expectQueueInNewBrowser(browser, u, 3);
    });
  }

  test("되돌리기: 저장 실패한 변경을 버리고 서버에 저장된 목록으로 돌아간다", async ({ page, expectFailure }) => {
    expectFailure(QUEUE);
    const u = await userWithQueue(["s1005", "s1008"]);
    await loginAs(page, u);
    await page.route("**/api/me/queue", (r) => (r.request().method() === "PUT" ? r.abort("failed") : r.continue()));
    await gotoLoaded(page, "/songs/s1009");
    await v(page.getByRole("button", { name: "예약하기" })).click();
    await v(page.getByTestId("queue-revert-dock")).click();
    await expect(v(page.getByRole("button", { name: "예약하기" }))).toBeVisible();
    await expect(v(page.getByTestId("queue-sync-dock"))).toHaveCount(0);
    expect(await savedQueue(u)).toEqual(["s1005", "s1008"]);
  });

  test("빠른 추가·삭제: 저장 요청은 한 번에 하나, 늦은 응답이 최신 의도를 덮지 않는다", async ({ page }) => {
    const u = await userWithQueue(["s1005"]);
    await loginAs(page, u);
    let inflight = 0;
    let maxInflight = 0;
    let n = 0;
    await page.route("**/api/me/queue", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      n += 1;
      inflight += 1;
      maxInflight = Math.max(maxInflight, inflight);
      // 첫 저장 응답을 늦춘다(그 사이 사용자가 다시 바꿈)
      if (n === 1) await new Promise((res) => setTimeout(res, 1500));
      await route.continue();
      inflight -= 1;
    });
    await gotoLoaded(page, "/songs/s1008");
    const add = v(page.getByRole("button", { name: "예약하기" }));
    await add.click(); // 첫 저장: [s1005, s1008] (늦게 응답)
    await page.waitForTimeout(500);
    await v(page.getByRole("button", { name: "예약됨" })).click(); // 의도: [s1005]
    await expect(v(page.getByRole("button", { name: "예약하기" }))).toBeVisible();
    // 늦은 첫 응답이 와도 화면은 최신 의도를 유지하고, 이어서 최신 목록을 저장한다
    // 처음 목록도 [s1005]이므로 '저장 두 번이 모두 끝났는지'를 먼저 기다린다(늦은 첫 응답 뒤에 최신 목록 저장)
    await expect.poll(() => n === 2 && inflight === 0, { timeout: 10_000 }).toBe(true);
    expect(await savedQueue(u)).toEqual(["s1005"]);
    await expect(v(page.getByRole("button", { name: "예약하기" }))).toBeVisible();
    await expect(v(page.getByTestId("queue-sync-dock"))).toHaveCount(0);
    expect(maxInflight).toBe(1);
    expect(n).toBe(2);
  });

  test("서버 목록을 불러오는 중에 누른 예약은 불러온 목록 위에 적용되어 저장된다(덮어쓰지 않음)", async ({ page, browser }) => {
    const u = await userWithQueue(["s1005", "s1008"]);
    await loginAs(page, u);
    await page.route("**/api/me/queue", async (r) => {
      if (r.request().method() === "GET") await new Promise((res) => setTimeout(res, 2000));
      await r.continue();
    });
    await page.goto("/songs/s1009");
    await v(page.getByRole("button", { name: "예약하기" })).click();
    await expect.poll(() => savedQueue(u), { timeout: 10_000 }).toEqual(["s1005", "s1008", "s1009"]);
    await expect(v(page.getByRole("button", { name: "예약됨" }))).toBeVisible();
    await expectQueueInNewBrowser(browser, u, 3);
  });

  test("처음 불러오기 실패를 빈 예약으로 여기지 않는다: 그 상태로는 덮어쓰지 않고, 다시 불러오면 저장된 목록", async ({ page, expectFailure }) => {
    expectFailure(QUEUE);
    const u = await userWithQueue(["s1005", "s1008"]);
    await loginAs(page, u);
    await page.route("**/api/me/queue", (r) =>
      r.request().method() === "GET" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"ok":false,"error":{"code":"INTERNAL","message":"x"}}' }) : r.continue(),
    );
    await page.goto("/songs/s1009");
    const notice = v(page.getByTestId("queue-sync-dock"));
    await expect(notice).toContainText("예약 목록을 불러오지 못했어요.");
    await v(page.getByRole("button", { name: "예약하기" })).click();
    await expect(notice).toContainText("다시 불러온 뒤 예약해 주세요.");
    await expect(v(page.getByRole("button", { name: "예약하기" }))).toBeVisible();
    expect(await savedQueue(u)).toEqual(["s1005", "s1008"]);
    await page.unroute("**/api/me/queue");
    await notice.getByTestId("queue-reload-dock").click();
    await expect(v(page.getByTestId("queue-sync-dock"))).toHaveCount(0);
    await page.goto("/");
    await expect(v(page.getByTestId("open-queue"))).toHaveText("예약 2곡");
  });

  test("저장 중 로그아웃 후 다른 계정으로 로그인: B가 새로 예약하면 A 요청이 끝나기 전에도 저장되고, A의 늦은 응답은 B 화면을 바꾸지 않는다", async ({ page, expectFailure }) => {
    // Codex 검증 V-01: 페이지를 다시 불러오지 않고(같은 JS 상태) 계정을 바꾼 뒤 B가 새 예약을 만든다
    expectFailure(QUEUE); // A의 늦은 저장 요청은 거부된다(세션이 끝났으면 401, B 세션으로 도착하면 409 OWNER_MISMATCH)
    const a = await userWithQueue(["s1005"]);
    const b = await userWithQueue(["s1008", "s1009"]);
    await loginAs(page, a);
    let release!: () => void;
    const held = new Promise<void>((res) => (release = res));
    let puts = 0;
    await page.route("**/api/me/queue", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      puts += 1;
      if (puts === 1) await held; // A의 첫 저장만 붙잡는다
      await route.continue().catch(() => undefined);
    });
    await gotoLoaded(page, "/songs/s1008");
    await v(page.getByRole("button", { name: "예약하기" })).click();
    await expect.poll(() => puts).toBe(1); // A 저장 요청이 나가 붙잡힌 상태
    await v(page.getByRole("link", { name: "MY" })).click();
    await v(page.getByTestId("logout")).click();
    // 로그아웃 처리(세션 삭제 → 상태 초기화 → 홈으로 이동)가 끝난 뒤 다음 조작
    await expect(page).toHaveURL(/\/$/);
    const loginLink = v(page.getByRole("link", { name: "로그인", exact: true }));
    await expect(loginLink).toBeVisible();
    await loginLink.click(); // 상단 로그인 링크: 화면 안 이동(새로고침 없음)
    await expect(page).toHaveURL(/\/login$/);
    await v(page.getByTestId("auth-email")).fill(b.email);
    await v(page.getByTestId("auth-password")).fill(b.password);
    const bLoaded = page.waitForResponse((r) => QUEUE.test(r.url()) && r.request().method() === "GET");
    await v(page.getByTestId("auth-submit")).click();
    await bLoaded;
    await expect(page).toHaveURL(/\/my$/); // 로그인 기본 이동
    await v(page.getByRole("link", { name: "홈", exact: true })).click(); // 화면 안 이동
    await expect(v(page.getByTestId("open-queue"))).toHaveText("예약 2곡");
    // B가 새 곡을 예약: A 요청이 아직 붙잡혀 있어도 B 저장이 나가야 한다
    await v(page.getByTestId("song-row-1007")).click();
    await v(page.getByRole("button", { name: "첫눈 예보 예약", exact: true })).click();
    await expect.poll(() => savedQueue(b), { timeout: 5_000 }).toEqual(["s1008", "s1009", "s1007"]);
    await expect(v(page.getByTestId("open-queue"))).toHaveText("예약 3곡");
    release(); // 이제 A의 저장 요청이 서버로 간다(A 세션은 이미 끝남)
    await expect.poll(() => puts).toBe(2);
    await page.waitForTimeout(500);
    await expect(v(page.getByTestId("open-queue"))).toHaveText("예약 3곡");
    await expect(v(page.getByTestId("queue-sync-dock"))).toHaveCount(0);
    expect(await savedQueue(b)).toEqual(["s1008", "s1009", "s1007"]);
    // A의 API 세션은 브라우저 로그아웃으로 끝났으므로 DB에서 직접 확인: 늦은 요청이 B 목록을 A에 쓰거나 A를 바꾸지 않았다
    const aRows = await dbQuery<{ songId: string }>(`SELECT "songId" FROM "QueueItem" WHERE "userId" = $1 ORDER BY position`, [a.id]);
    expect(aRows.map((r) => r.songId)).toEqual(["s1005"]);
  });

  test("A→B→A 전환: 옛 A 저장이 늦게 도착해도 최신 A 예약이 서버와 화면에 남는다(재검수 RV-01)", async ({ page }) => {
    test.setTimeout(90_000); // 붙잡은 요청이 끝내 응답하지 않으면(WebKit에서 관찰) 저장 시간 제한 30초 뒤 이어진다
    const a = await userWithQueue(["s1005"]);
    const b = await userWithQueue(["s1008"]);
    const dbQueue = async (u: TestUser) =>
      (await dbQuery<{ songId: string }>(`SELECT "songId" FROM "QueueItem" WHERE "userId" = $1 ORDER BY position`, [u.id])).map((r) => r.songId);
    await loginAs(page, a);
    let release!: () => void;
    const held = new Promise<void>((res) => (release = res));
    const puts: string[][] = [];
    await page.route("**/api/me/queue", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      puts.push((route.request().postDataJSON() as { songIds: string[] }).songIds);
      if (puts.length === 1) await held; // 옛 A 저장만 붙잡는다
      await route.continue();
    });
    // 새로고침 없이(같은 JS 상태) 로그아웃·로그인·이동
    const switchTo = async (u: TestUser) => {
      await v(page.getByRole("link", { name: "MY", exact: true })).click();
      await v(page.getByTestId("logout")).click();
      await expect(page).toHaveURL(/\/$/);
      await v(page.getByRole("link", { name: "로그인", exact: true })).click();
      await v(page.getByTestId("auth-email")).fill(u.email);
      await v(page.getByTestId("auth-password")).fill(u.password);
      await v(page.getByTestId("auth-submit")).click();
      await expect(page).toHaveURL(/\/my$/);
      await v(page.getByRole("link", { name: "홈", exact: true })).click();
    };
    const reserve = async (n: number, title: string) => {
      await v(page.getByTestId(`song-row-${n}`)).click();
      await v(page.getByRole("button", { name: `${title} 예약`, exact: true })).click();
    };

    await gotoLoaded(page, "/songs/s1008");
    await v(page.getByRole("button", { name: "예약하기", exact: true })).click();
    await expect.poll(() => puts.length).toBe(1);
    await switchTo(b);
    await reserve(1007, "첫눈 예보");
    await expect.poll(() => dbQueue(b)).toEqual(["s1008", "s1007"]);
    await switchTo(a);
    await reserve(1009, "달리는 동화");
    await v(page.getByTestId("open-queue")).click();
    const sheet = v(page.getByTestId("queue-sheet"));
    await expect(sheet.getByTestId("queue-saving")).toBeVisible();
    await page.waitForTimeout(600); // 저장 타이머(250ms)가 지나도 옛 A 저장을 기다린다
    expect(puts).toEqual([["s1005", "s1008"], ["s1008", "s1007"]]);
    await expect(sheet.getByTestId("queue-saving")).toBeVisible();

    release();
    await expect.poll(() => puts.length, { timeout: 40_000 }).toBe(3);
    await expect(sheet.getByTestId("queue-saving")).toHaveCount(0);
    expect(puts[2]).toEqual(["s1005", "s1009"]);
    expect(await dbQueue(a)).toEqual(["s1005", "s1009"]);
    expect(await dbQueue(b)).toEqual(["s1008", "s1007"]);
    // 곡 수가 아니라 어떤 곡인지 확인한다(옛 목록도 2곡이라 개수로는 구분되지 않는다)
    await expect(sheet).toContainText("엄마의 라디오");
    await expect(sheet).toContainText("달리는 동화");
    await expect(sheet).not.toContainText("골목 끝 세탁소");
    await expect(v(page.getByTestId("queue-sync-sheet"))).toHaveCount(0);
    await page.reload();
    await expect(v(page.getByTestId("open-queue"))).toHaveText("예약 2곡");
    expect(await dbQueue(a)).toEqual(["s1005", "s1009"]);
  });
});

test.describe("P2-01 남은 제재 안내(화면)", () => {
  test("A만 소명 수용: 운영자에게 '아직 비공개', 창작자에게 남은 신고와 소명 창, 비회원은 볼 수 없음", async ({ page, expectFailure }) => {
    expectFailure(/\/api\/songs\/[A-Za-z0-9_-]+$/); // 비공개 곡 조회는 의도한 404
    const creator = await newUser("창작");
    const title = `남은제재 ${Date.now().toString(36)}`;
    const song = await publicSong(creator, { title });
    const ra = await (await newUser("신고A")).api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: song.id, reason: "권리 침해", detail: "" });
    const rb = await (await newUser("신고B")).api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: song.id, reason: "스팸", detail: "" });
    const ad = await asDemo("demoadmin");
    await ad.post(`/api/admin/reports/${ra.id}`, { action: "takedown", reason: "권리 침해 소지" });
    await ad.post(`/api/admin/reports/${rb.id}`, { action: "takedown", reason: "스팸 의심" });
    await creator.api.post(`/api/reports/${ra.id}/appeal`, { text: "직접 만든 곡이에요. 증빙을 냈어요." });

    await loginAs(page, "demoadmin");
    await page.goto("/admin");
    const card = v(page.getByTestId(`report-${ra.id}`));
    await card.getByTestId(`restore-report-${ra.id}`).click();
    await expect(card.getByRole("button", { name: "소명 수용 확정" })).toBeDisabled();
    await card.getByLabel("소명 수용 사유").fill("증빙 확인, 권리 침해 아님");
    await card.getByRole("button", { name: "소명 수용 확정" }).click();
    await expect(v(page.getByTestId("admin-msg"))).toHaveText("소명 수용 처리했어요. 다만 게시물은 게시중단·소명 중인 신고 1건 때문에 아직 비공개예요.");

    await loginAs(page, creator);
    await page.goto(`/my/songs/${song.id}`);
    await expect(v(page.getByTestId("my-song-state"))).toContainText("게시중단");
    const list = v(page.getByTestId("my-song-sanctions"));
    await expect(list.locator("li")).toHaveCount(1);
    await expect(list).toContainText("신고(스팸): 게시중단, 소명할 수 있어요");
    await expect(v(page.getByTestId("appeal-form"))).toHaveCount(1);
    await page.goto("/notifications");
    await expect(v(page.getByText(/소명이 받아들여졌어요\. 다만 게시중단·소명 중인 신고 1건 때문에 아직 공개되지 않아요/))).toBeVisible();

    await page.context().clearCookies();
    await page.goto(`/songs/${song.id}`);
    await expect(v(page.getByText("없는 곡이거나 공개되지 않은 곡이에요."))).toBeVisible();
  });
});

test.describe("P2-02 커버 동의(화면)", () => {
  test("미동의 제출은 요청을 보내지 않고 막는다, 동의 후 제출하면 서버에 동의 기록이 남는다", async ({ page }) => {
    const creator = await newUser("창작");
    const song = await publicSong(creator);
    const singer = await newUser("가창");
    await loginAs(page, singer);
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/covers")) posts.push(r.postData() ?? "");
    });
    await page.goto(`/songs/${song.id}/sing`);
    await v(page.getByTestId("sns-url")).fill(youtubeUrl());
    await v(page.getByTestId("submit-cover")).click();
    await expect(v(page.getByText("확인 항목에 동의해야 등록할 수 있어요."))).toBeVisible();
    expect(posts).toHaveLength(0);
    await v(page.getByTestId("agree")).check();
    await v(page.getByTestId("submit-cover")).click();
    await expect(v(page.getByRole("heading", { name: "커버를 등록했어요" }))).toBeVisible();
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0])).toMatchObject({ agree: true });
    const [rec] = await dbQuery<{ consent: string; consentTerms: string }>(`SELECT consent, "consentTerms" FROM "Cover" WHERE "songId" = $1 AND "singerId" = $2`, [song.id, singer.id]);
    expect(rec.consent).toBe("agreed");
    expect(rec.consentTerms.length).toBeGreaterThan(0);
  });
});

test.describe("P2-04 탐색 페이지 경계(화면)", () => {
  test("조건에 맞는 곡이 120개면 50개씩 '더 보기'로 끝까지 닿고, 빈 상태는 정말 없을 때만", async ({ page }) => {
    const creator = await newUser("창작");
    const tag = `P2E${Date.now().toString(36)}`;
    const rows = await insertPublicSongs(creator.id, tag, 120);
    await page.goto(`/explore?q=${tag}&status=waiting-first`);
    const items = v(page.locator('[data-testid^="explore-row-"]'));
    await expect(items).toHaveCount(50);
    await expect(v(page.getByText("조건에 맞는 곡이 없어요."))).toHaveCount(0);
    await v(page.getByTestId("explore-more")).click();
    await expect(items).toHaveCount(100);
    await v(page.getByTestId("explore-more")).click();
    await expect(items).toHaveCount(120);
    await expect(v(page.getByTestId("explore-more"))).toHaveCount(0);
    await expect(v(page.getByTestId(`explore-row-${rows[119].number}`))).toBeVisible();
    // 모집 마감 조건에는 실제로 맞는 곡이 없다 → 빈 상태
    await page.goto(`/explore?q=${tag}&status=closed`);
    await expect(v(page.getByText("조건에 맞는 곡이 없어요."))).toBeVisible();
  });

  test("홈 목록(화면 캐시)에 없는 번호도 번호 입력으로 서버에서 찾는다", async ({ page }) => {
    await page.goto("/");
    await expect(v(page.locator('[data-testid^="song-row-"]')).first()).toBeVisible();
    // 화면을 연 뒤에 생긴 곡: 캐시에 없다
    const creator = await newUser("창작");
    const [row] = await insertPublicSongs(creator.id, `P2N${Date.now().toString(36)}`, 1);
    await v(page.getByTestId("open-number-pad")).click();
    const dlg = v(page.getByTestId("number-pad"));
    await dlg.locator("#song-number").fill(String(row.number));
    await expect(dlg.getByText(row.title)).toBeVisible();
    await dlg.getByRole("button", { name: "선택" }).click();
    await expect(v(page.getByTestId("selected-title"))).toHaveText(row.title);
  });
});

void addCover;
