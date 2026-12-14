import { expect, test } from "./fixtures";

test.describe("홈 선곡기", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("selected-title")).toHaveText("엄마의 라디오");
  });

  test("원본 시안의 시연 데이터가 보인다", async ({ page }) => {
    await expect(page.getByText("1005번 곡")).toBeVisible();
    await expect(page.getByTestId("selected-voices")).toHaveText("목소리 5");
    await expect(page.getByText("지지직 소리 너머 젊은 엄마가 웃네").locator("visible=true").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "첫 커버 대기" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /첫 커버를 기다려요/ })).toBeVisible();
    for (const n of [1007, 1008, 1009]) await expect(page.getByTestId(`song-row-${n}`)).toBeVisible();
    await expect(page.getByText("DEMO").first()).toBeVisible();
  });

  test("곡 선택은 상단 정보만 바꾸고 자동재생하지 않는다", async ({ page }) => {
    await page.getByTestId("song-row-1008").click();
    await expect(page.getByTestId("selected-title")).toHaveText("골목 끝 세탁소");
    await expect(page.getByTestId("song-row-1008")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("mini-play")).toHaveText(/미리듣기/);
    const st = await page.evaluate(() => document.querySelectorAll("audio").length);
    expect(st).toBe(0); // 재생 조작 전에는 오디오 요소조차 만들지 않음
  });

  test("미리듣기 재생·일시정지, 페이지 이동 후에도 재생 유지", async ({ page }) => {
    const play = page.getByTestId("mini-play");
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed", "true", { timeout: 10_000 });
    await expect(play).toHaveText(/일시정지/);
    await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "탐색" }).click();
    await expect(page).toHaveURL(/\/explore/);
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/);
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/이어듣기/);
  });

  test("재생 중인 곡과 선택곡을 구분해 표시한다", async ({ page }) => {
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
    await page.getByTestId("song-row-1007").click();
    await expect(page.getByTestId("selected-title")).toHaveText("첫눈 예보");
    const region = page.getByRole("region", { name: "미니 플레이어" });
    await expect(region.getByText("재생 중")).toBeVisible();
    await expect(region.getByRole("link", { name: /엄마의 라디오/ })).toBeVisible();
  });

  test("음원 로딩 실패 시 오류를 알리고 다시 시도할 수 있다", async ({ page, expectFailure }) => {
    expectFailure(/\/demo-audio\/tone-\d+\.mp3$/);
    await page.route("**/demo-audio/*.mp3", (r) => r.abort());
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("player-status")).toContainText("불러오지 못했어요", { timeout: 10_000 });
    await expect(page.getByTestId("mini-play")).toHaveText(/다시 시도/);
    await page.unroute("**/demo-audio/*.mp3");
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
  });

  test("미리듣기 음원이 없는 곡은 안내한다", async ({ page }) => {
    await page.getByRole("button", { name: "전체", exact: true }).click();
    await page.getByTestId("song-row-1010").click();
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("player-status")).toHaveText("미리듣기 음원이 없어요");
    await expect(page.getByTestId("player-live")).toHaveText("이 곡은 미리듣기 음원이 아직 없어요. 곡 정보에서 가사를 보고 불러 볼 수 있어요.");
  });

  test("번호 입력 모달: 찾기, 없는 번호, Esc 닫기", async ({ page }) => {
    await page.getByTestId("open-number-pad").click();
    const dlg = page.getByTestId("number-pad");
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "9", exact: true }).click();
    for (let i = 0; i < 3; i++) await dlg.getByRole("button", { name: "9", exact: true }).click();
    await expect(dlg.getByText("9999번 곡이 없어요")).toBeVisible();
    await dlg.locator("#song-number").fill("1008");
    await expect(dlg.getByText("골목 끝 세탁소")).toBeVisible();
    await dlg.getByRole("button", { name: "선택" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByTestId("selected-title")).toHaveText("골목 끝 세탁소");
    await page.getByTestId("open-number-pad").click();
    await page.keyboard.press("Escape");
    await expect(dlg).toBeHidden();
  });

  test("예약 큐: 플레이어에서 예약하면 예약 N곡이 늘고 새로고침 후에도 유지", async ({ page }) => {
    await expect(page.getByTestId("open-queue")).toHaveText("예약 0곡");
    await page.getByRole("region", { name: "미니 플레이어" }).getByRole("button", { name: /예약$/ }).click();
    await expect(page.getByTestId("open-queue")).toHaveText("예약 1곡");
    await page.reload();
    await expect(page.getByTestId("open-queue")).toHaveText("예약 1곡");
    await page.getByTestId("open-queue").click();
    const sheet = page.getByTestId("queue-sheet");
    await expect(sheet.getByText("엄마의 라디오")).toBeVisible();
    await expect(sheet.getByText("일정 예약이나 결제가 아니에요")).toBeVisible();
    await sheet.getByRole("button", { name: "엄마의 라디오 예약 빼기" }).click();
    await expect(sheet.getByText("아직 예약한 곡이 없어요")).toBeVisible();
  });

  test("키보드만으로 필터를 바꾸고 곡을 고를 수 있다", async ({ page }) => {
    const all = page.getByRole("button", { name: "전체", exact: true });
    await all.focus();
    await page.keyboard.press("Enter");
    await expect(all).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /전체 곡/ })).toBeVisible();
    const row = page.getByTestId("song-row-1001");
    await row.focus();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("selected-title")).toHaveText("봄날의 정류장");
    const outline = await row.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe("none");
  });

  test("이 곡 부르기는 선택곡의 참여 화면으로 간다", async ({ page }) => {
    await page.getByTestId("song-row-1009").click();
    await page.getByTestId("sing-cta").click();
    await expect(page).toHaveURL(/\/songs\/s1009\/sing/);
    await expect(page.getByRole("heading", { name: "달리는 동화 부르기" })).toBeVisible();
  });
});
