import { expect, test } from "./fixtures";

const ROUTES = ["/", "/explore", "/songs/s1005", "/songs/s1005/sing", "/upload", "/challenges", "/challenges/ch1", "/challenges/new", "/my", "/proof", "/login", "/notifications", "/admin", "/profile/dalmuri", "/no-such-page"];
const WIDTHS = [360, 390, 430, 768, 1440];

for (const width of WIDTHS) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: width >= 1024 ? 900 : width === 768 ? 1024 : 800 } });

    test("모든 화면에 가로 넘침이 없다", async ({ page, expectFailure }) => {
      expectFailure(/\/no-such-page$/); // 없는 주소 방문은 의도한 404
      for (const r of ROUTES) {
        await page.goto(r);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${r} 가로 넘침`).toBeLessThanOrEqual(0);
      }
    });

    test("홈: 하단 도크가 목록·조작부를 가리지 않는다", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByTestId("home")).toHaveAttribute("aria-busy", "false"); // 준비되기 전의 클릭은 버려질 수 있다
      await page.getByRole("button", { name: "전체", exact: true }).click();
      // 곡 목록은 서버에서 불러온다: 마지막 곡과 선택곡 조작부가 나온 뒤 잰다
      await expect(page.getByTestId("song-row-1011")).toBeAttached();
      await expect(page.getByTestId("sing-cta")).toBeVisible();
      const dockTop = await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top);
      const ctl = await page.getByTestId("sing-cta").boundingBox();
      expect(ctl!.y + ctl!.height).toBeLessThanOrEqual(dockTop + 1);
      // 목록 마지막 곡까지 스크롤하면 도크 위에 완전히 보인다
      const last = page.getByTestId("song-row-1011");
      await last.scrollIntoViewIfNeeded();
      const b = await last.boundingBox();
      expect(b!.y + b!.height).toBeLessThanOrEqual(dockTop + 1);
      // 홈 문서 자체는 스크롤되지 않는다(목록만 스크롤)
      const docScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      expect(docScroll).toBeLessThanOrEqual(1);
    });

    test("탐색: 기본 곡명이 잘리지 않고 번호·제목·상태가 겹치지 않는다 (A12)", async ({ page }) => {
      await page.goto("/explore");
      for (const n of [1001, 1003, 1004]) {
        const row = page.getByTestId(`explore-row-${n}`).filter({ visible: true });
        const title = row.getByTestId("explore-title");
        const m = await title.evaluate((el) => ({ h: el.scrollHeight - el.clientHeight, w: el.scrollWidth - el.clientWidth }));
        expect(m.h, `${n} 제목 세로 잘림`).toBeLessThanOrEqual(1);
        expect(m.w, `${n} 제목 가로 잘림`).toBeLessThanOrEqual(1);
        const boxes = await row.evaluate((el) =>
          Array.from(el.querySelectorAll(":scope > span, :scope > span > span"), (c) => c.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom })),
        );
        const [num, , main, status] = boxes;
        expect(num.r, `${n} 번호와 제목 겹침`).toBeLessThanOrEqual(main.l + 0.5);
        const overlap = !(status.r <= main.l || status.l >= main.r || status.b <= main.t || status.t >= main.b);
        expect(overlap, `${n} 상태와 제목 겹침`).toBe(false);
      }
    });

    test("서브 화면: 마지막 내용이 도크 위까지 스크롤된다", async ({ page }) => {
      await page.goto("/songs/s1005");
      await page.getByTestId("report-open").scrollIntoViewIfNeeded();
      const dockTop = await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top);
      const b = await page.getByTestId("report-open").boundingBox();
      expect(b!.y + b!.height).toBeLessThanOrEqual(dockTop + 1);
    });
  });
}

// 실제 브라우저에서 보이는 높이: 아이폰 사파리(주소창 있음) 664·아이폰 SE 553, 작은 노트북 620
for (const vp of [{ width: 390, height: 664 }, { width: 375, height: 553 }, { width: 1280, height: 620 }]) {
  test(`낮은 화면 ${vp.width}x${vp.height}: 홈 조작부가 도크에 가려지지 않고 눌린다`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto("/");
    await expect(page.getByTestId("song-row-1008")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const dockTop = await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top);
    const b = await page.getByTestId("sing-cta").boundingBox();
    expect(b!.y + b!.height).toBeLessThanOrEqual(dockTop + 1);
    await page.getByTestId("open-queue").click();
    await expect(page.getByTestId("queue-sheet")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("sing-cta").click();
    await expect(page).toHaveURL(/\/sing$/);
  });
}

test("주 메뉴 이동과 현재 위치 표시", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "주 메뉴" });
  for (const [label, url] of [
    ["탐색", /\/explore/],
    ["등록", /\/upload/],
    ["챌린지", /\/challenges/],
    ["MY", /\/my/],
    ["홈", /\/$/],
  ] as const) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
  }
});
