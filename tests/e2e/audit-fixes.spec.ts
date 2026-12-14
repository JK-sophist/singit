import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * docs/audit/CODEX_AUDIT.md A01~A14 회귀 테스트.
 * 각 테스트는 검수의 재현 경로를 실제 UI로 따라가고, 저장 상태(localStorage)와 오디오 요소 상태까지 확인한다.
 * Next.js는 이전 화면을 숨긴 채 보존하므로(Activity) 화면 요소는 visible 필터로 고른다.
 */
const FIXED_NOW = new Date("2026-12-14T12:00:00+09:00");
const v = (l: Locator) => l.filter({ visible: true });

async function demoState(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("singit-demo-v3") ?? "{}").state);
}

async function audios(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("audio"), (a) => ({
      src: a.currentSrc || a.getAttribute("src") || "",
      paused: a.paused,
      time: a.currentTime,
      ready: a.readyState,
      global: a.dataset.singitPlayer === "global",
    })),
  );
}

async function submitCover(page: Page, url: string) {
  await v(page.getByTestId("sns-url")).fill(url);
  await v(page.getByTestId("agree")).check();
  await v(page.getByTestId("submit-cover")).click();
}

test.describe("A01 챌린지 진입 맥락", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
  });

  test("'이 챌린지에 참여하기'로 들어와 기본값 그대로 제출하면 ch1 참여작이 된다", async ({ page }) => {
    await page.goto("/challenges/ch1");
    await expect(v(page.getByTestId("entries")).getByRole("listitem")).toHaveCount(4);
    await v(page.getByTestId("join-challenge")).click();
    await expect(page).toHaveURL(/\/songs\/s1005\/sing\?challenge=ch1$/);
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue("ch1");
    // 새로고침해도 같은 맥락
    await page.reload();
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue("ch1");
    await submitCover(page, "https://youtu.be/AuditChall1");
    await expect(v(page.getByTestId("joined-challenge"))).toContainText("엄마의 라디오, 첫 무대를 찾습니다");
    const st = await demoState(page);
    const mine = st.covers.find((c: { url: string }) => c.url === "https://youtu.be/AuditChall1");
    expect(mine.challengeId).toBe("ch1");
    expect(mine.source).toBe("user");
    await page.goto("/challenges/ch1");
    await expect(v(page.getByTestId("entries")).getByRole("listitem")).toHaveCount(5);
  });

  test("'첫 참여작 올리기'도 챌린지를 전달한다", async ({ page }) => {
    await page.goto("/challenges/ch2"); // 하늘수(시연 계정) 소유 초안
    await v(page.getByTestId("to-open")).click();
    await v(page.getByTestId("first-entry")).click();
    await expect(page).toHaveURL(/\/songs\/s1007\/sing\?challenge=ch2$/);
    await submitCover(page, "https://youtu.be/AuditFirst1");
    await expect(v(page.getByTestId("joined-challenge"))).toBeVisible();
    await page.goto("/challenges/ch2");
    await expect(v(page.getByTestId("entries")).getByRole("listitem")).toHaveCount(1);
  });

  test("일반 진입은 고르지 않으면 챌린지 없이 저장된다", async ({ page }) => {
    await page.goto("/songs/s1005/sing");
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue("");
    await submitCover(page, "https://youtu.be/AuditPlain1");
    await expect(v(page.getByText("챌린지 없이 곡 커버로 등록했어요."))).toBeVisible();
    const st = await demoState(page);
    expect(st.covers.find((c: { url: string }) => c.url === "https://youtu.be/AuditPlain1").challengeId).toBeUndefined();
  });

  for (const [song, chId, reason] of [
    ["s1005", "ch5", "이 곡의 챌린지가 아니에요"],
    ["s1002", "ch5", "취소된 챌린지예요"],
    ["s1004", "ch4", "참여를 마감했어요"],
    ["s1005", "nope", "찾을 수 없는 챌린지예요"],
  ] as const) {
    test(`잘못된 챌린지(${chId} → ${song})는 거부하고 조용히 일반 커버로 저장하지 않는다`, async ({ page }) => {
      await page.goto(`/songs/${song}/sing?challenge=${chId}`);
      await expect(v(page.getByTestId("challenge-blocked"))).toContainText(reason);
      await submitCover(page, "https://youtu.be/AuditWrong1");
      await expect(v(page.getByText(/챌린지에 참여할지 골라 주세요/))).toBeVisible();
      expect((await demoState(page))?.covers?.some((c: { url: string }) => c.url === "https://youtu.be/AuditWrong1") ?? false).toBe(false);
      // 사용자가 명시적으로 '챌린지 없이 등록'을 고르면 일반 커버로 등록된다
      await v(page.getByTestId("challenge-select")).selectOption("");
      await v(page.getByTestId("submit-cover")).click();
      await expect(v(page.getByText("챌린지 없이 곡 커버로 등록했어요."))).toBeVisible();
    });
  }
});

test.describe("A03/A04 마감일 검증과 기한 지난 참여 차단", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
  });

  test("초안 마감일을 비우거나 과거로 저장하면 필드 오류만 나고 예외가 없다", async ({ page }) => {
    await page.goto("/challenges/ch2");
    await v(page.getByTestId("ch-edit-open")).click();
    const dl = v(page.getByTestId("ed-dl"));
    await dl.fill("");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByText("마감일을 고르세요."))).toBeVisible();
    await expect(dl).toBeFocused();
    await dl.fill("2020-01-01");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByText("마감일은 오늘 이후여야 해요."))).toBeVisible();
    const st = await demoState(page);
    expect(st?.challenges?.find((c: { id: string }) => c.id === "ch2")?.deadline ?? "2027-02-15T14:59:59Z").toBe("2027-02-15T14:59:59Z");
  });

  test("모집 중 단축은 거부, 연장은 허용", async ({ page }) => {
    await page.goto("/challenges/ch1");
    await v(page.getByTestId("as-owner")).check();
    await v(page.getByTestId("ch-edit-open")).click();
    await v(page.getByTestId("ed-dl")).fill("2027-01-15");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByText("참여 받는 중에는 마감일을 앞당길 수 없어요. 연장만 가능해요."))).toBeVisible();
    await v(page.getByTestId("ed-dl")).fill("2027-02-10");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByTestId("ch-msg"))).toHaveText("수정했어요.");
    await expect(v(page.getByText("2027.02.10 23:59 (한국시간) 마감"))).toBeVisible();
  });

  test("재검수 R02: 모집 중 챌린지에서 마감일은 그대로 두고 설명만 고치면 저장되고, 새로고침 뒤에도 설명 유지·마감 시각 불변", async ({ page }) => {
    await page.goto("/challenges/ch1");
    await v(page.getByTestId("as-owner")).check();
    await v(page.getByTestId("ch-edit-open")).click();
    await expect(v(page.getByTestId("ed-dl"))).toHaveValue("2027-01-31"); // 폼은 기존 마감일을 그대로 보낸다
    await v(page.getByTestId("ed-desc")).fill("설명만 바꿔요");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByTestId("ch-msg"))).toHaveText("수정했어요.");
    await expect(v(page.getByText("앞당길 수 없어요"))).toHaveCount(0);
    await page.reload();
    await expect(v(page.getByText("설명만 바꿔요"))).toBeVisible();
    await expect(v(page.getByText("2027.01.31 23:59 (한국시간) 마감"))).toBeVisible();
    const st = await demoState(page);
    const saved = st?.challenges?.find((c: { id: string }) => c.id === "ch1");
    expect(saved?.description).toBe("설명만 바꿔요");
    expect(Date.parse(saved?.deadline)).toBe(Date.parse("2027-01-31T14:59:59Z"));
  });

  test("마감일이 지난 초안은 공개할 수 없다(저장 우회 경로 차단)", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-03-01T09:00:00+09:00")); // ch2 마감(2027-02-15) 이후
    await page.goto("/challenges/ch2");
    await v(page.getByTestId("to-open")).click();
    await expect(v(page.getByTestId("ch-msg"))).toContainText("마감일이 이미 지났어요");
    await expect(v(page.locator('[data-status="draft"]')).first()).toBeVisible();
  });

  test("기한이 지난 open 챌린지는 상태가 open이어도 새 참여를 받지 않는다", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-02-01T00:00:01+09:00")); // ch1 마감 직후
    await page.goto("/challenges/ch1");
    await expect(v(page.getByTestId("past-deadline"))).toBeVisible();
    await expect(page.getByTestId("join-challenge")).toHaveCount(0);
    await expect(v(page.getByTestId("join-closed"))).toBeVisible();
    await page.goto("/songs/s1005/sing?challenge=ch1");
    await expect(v(page.getByTestId("challenge-blocked"))).toContainText("마감 시각");
  });

  test("페이지를 연 뒤 마감되면 제출 직전 재검사로 막는다", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-01-31T23:58:00+09:00"));
    await page.goto("/songs/s1005/sing?challenge=ch1");
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue("ch1");
    await page.clock.setFixedTime(new Date("2027-02-01T00:00:30+09:00"));
    await submitCover(page, "https://youtu.be/AuditLate01");
    await expect(v(page.getByText(/마감 시각.*지나 참여를 받지 않아요/))).toBeVisible();
    expect((await demoState(page))?.covers?.some((c: { url: string }) => c.url === "https://youtu.be/AuditLate01") ?? false).toBe(false);
  });
});

async function reportSong(page: Page, songId: string, reason: string) {
  await page.goto(`/songs/${songId}`);
  await v(page.getByTestId("report-open")).click();
  const sheet = v(page.getByTestId("report-sheet"));
  await sheet.getByLabel(reason).check();
  await sheet.getByRole("button", { name: "신고 접수" }).click();
  await expect(sheet.getByText("신고를 접수했어요.")).toBeVisible();
}

test.describe("A02 곡 게시중단", () => {
  test("신고→게시중단 후 검색·상세·참여·프로필·홈에서 빠지고 새로고침 뒤에도 같다", async ({ page }) => {
    await reportSong(page, "s1002", "스팸");
    await page.goto("/admin");
    const card = v(page.locator('[data-testid^="report-r-"]')).filter({ hasText: "네온 산책" });
    await card.getByRole("button", { name: "게시중단" }).click();
    await expect(card.getByText("게시중단됨")).toBeVisible();
    await expect(card.getByText("게시중단 결정")).toBeVisible();

    await page.goto("/explore?q=네온");
    await expect(v(page.getByText("조건에 맞는 곡이 없어요."))).toBeVisible();
    await page.goto("/songs/s1002");
    await expect(v(page.getByText("신고 처리 결과 게시중단된 곡이에요."))).toBeVisible();
    await page.reload();
    await expect(v(page.getByText("신고 처리 결과 게시중단된 곡이에요."))).toBeVisible();
    await page.goto("/songs/s1002/sing");
    await expect(page.getByTestId("submit-cover")).toHaveCount(0);
    await page.goto("/profile/coderun");
    await expect(v(page.getByText("네온 산책"))).toHaveCount(0);
    await page.goto("/");
    await v(page.getByRole("button", { name: "전체", exact: true })).click();
    await expect(page.getByTestId("song-row-1002")).toHaveCount(0);
    const st = await demoState(page);
    expect(st.songs.find((x: { id: string }) => x.id === "s1002")).toMatchObject({ rightsStatus: "confirmed", moderationStatus: "taken-down" });
  });

  test("재생·선택·예약 중인 곡이 게시중단되면 재생을 멈추고 선택을 옮기며 예약에 안내한다", async ({ page }) => {
    await reportSong(page, "s1002", "권리 침해");
    await page.goto("/");
    await v(page.getByRole("button", { name: "전체", exact: true })).click();
    await v(page.getByTestId("song-row-1002")).click();
    await page.getByRole("region", { name: "미니 플레이어" }).getByRole("button", { name: /예약$/ }).click();
    await page.goto("/admin"); // 선택곡(1002)이 하단 플레이어에 그대로 보인다
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
    const card = v(page.locator('[data-testid^="report-r-"]')).filter({ hasText: "네온 산책" });
    await card.getByRole("button", { name: "게시중단" }).click();
    await expect(page.getByTestId("player-status")).toHaveText("지금은 들을 수 없는 곡이에요");
    const [a] = await audios(page);
    expect(a.paused).toBe(true);
    await expect(page.getByTestId("mini-play")).toHaveText(/다시 시도/);
    await page.getByTestId("mini-play").click(); // 다시 눌러도 재생되지 않는다
    await expect(page.getByTestId("player-status")).toHaveText("지금은 들을 수 없는 곡이에요");
    expect((await audios(page))[0].paused).toBe(true);
    const st = await demoState(page);
    expect(st.selectedSongId).toBe("s1005"); // 공개 곡으로 선택이 옮겨짐
    await page.goto("/");
    await page.getByTestId("open-queue").click();
    await expect(v(page.getByTestId("queue-sheet")).getByText("게시중단되었거나 비공개가 되어 들을 수 없어요")).toBeVisible();
  });
});

test.describe("A05 제출 영상 확인", () => {
  test.beforeEach(async ({ page, context }) => {
    await page.clock.setFixedTime(FIXED_NOW);
    // 외부로 실제 접속하지 않도록 새 창 요청을 가짜 응답으로 막는다(연결 주소만 검증)
    await context.route(/^https:\/\/(youtu\.be|www\.youtube\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>" }));
  });

  test("내가 등록한 커버는 키보드로 열 수 있고, fixture는 더미로 표시된다", async ({ page, context }) => {
    await page.goto("/songs/s1007/sing");
    await submitCover(page, "https://www.youtube.com/watch?v=AuditVideo1&si=x");
    await v(page.getByTestId("go-song")).click();
    const link = v(page.getByTestId("cover-video-link"));
    await expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=AuditVideo1");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAccessibleName(/하늘수님의 커버 영상 열기, YouTube 새 창/);
    await link.focus();
    const [popup] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Enter")]);
    expect(popup.url()).toBe("https://www.youtube.com/watch?v=AuditVideo1");
    await popup.close();

    await page.goto("/songs/s1005");
    await expect(v(page.getByTestId("cover-dummy")).first()).toHaveText("시연 더미");
    await expect(page.getByTestId("cover-video-link")).toHaveCount(0);
  });

  test("챌린지 참여작 목록에서도 제출 영상을 연다", async ({ page }) => {
    await page.goto("/songs/s1005/sing?challenge=ch1");
    await submitCover(page, "https://youtu.be/AuditEntry1");
    await page.goto("/challenges/ch1");
    await v(page.getByTestId("as-owner")).check();
    await expect(v(page.getByTestId("entries")).getByTestId("cover-video-link")).toHaveAttribute("href", "https://youtu.be/AuditEntry1");
  });
});

test.describe("A06/A07 전역 플레이어: 이어듣기, 원곡/MR 일원화", () => {
  test("1005 재생 → 1007 선택 → 일시정지 → 이어듣기는 1005를 이어서, 1007은 명시적으로만", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
    await v(page.getByTestId("song-row-1007")).click();
    await page.waitForTimeout(600);
    await page.getByTestId("mini-play").click(); // 일시정지
    await expect(page.getByTestId("mini-play")).toHaveText(/이어듣기/);
    await expect(page.getByTestId("mini-track")).toContainText("엄마의 라디오");
    await expect(page.getByTestId("play-selected")).toHaveText("선택곡 듣기: 첫눈 예보");
    const [paused] = await audios(page);
    expect(paused.paused).toBe(true);
    expect(paused.src).toMatch(/tone-1005\.mp3$/);

    await page.getByTestId("mini-play").click(); // 이어듣기
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/);
    const [resumed] = await audios(page);
    expect(resumed.src).toMatch(/tone-1005\.mp3$/);
    expect(resumed.time).toBeGreaterThanOrEqual(paused.time);

    await page.getByTestId("play-selected").click();
    await expect(page.getByTestId("mini-track")).toContainText("첫눈 예보");
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
    const all = await audios(page);
    expect(all).toHaveLength(1);
    expect(all[0].src).toMatch(/tone-1007\.mp3$/);
  });

  test("MR을 틀고 탐색으로 이동해도 하단에서 같은 MR을 제어, 원곡을 틀면 MR은 멈추고 이중 재생이 없다", async ({ page }) => {
    await page.goto("/songs/s1005");
    await v(page.getByTestId("detail-mr")).click();
    await expect(page.getByTestId("mini-mode")).toHaveText("MR");
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });

    await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "탐색" }).click();
    await expect(page).toHaveURL(/\/explore/);
    // 숨겨 보존된 상세 화면을 포함해 문서 전체의 audio는 전역 플레이어 하나뿐
    let all = await audios(page);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ global: true, paused: false });
    expect(all[0].ready).toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId("mini-mode")).toHaveText("MR");
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/이어듣기/);
    all = await audios(page);
    expect(all[0].paused).toBe(true);

    await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "탐색" }).click();
    await page.goBack(); // 상세로 돌아가기(보존 화면 복원)
    await expect(page).toHaveURL(/\/songs\/s1005$/);
    await v(page.getByTestId("detail-play")).click(); // 원곡 재생
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
    await expect(page.getByTestId("mini-mode")).toHaveCount(0);
    await expect(v(page.getByTestId("detail-mr"))).toHaveText("MR 재생");
    all = await audios(page);
    expect(all).toHaveLength(1);
    expect(all.filter((a) => !a.paused)).toHaveLength(1);
    expect(all[0].time).toBeLessThan(3); // 원곡은 처음부터(같은 파일이어도 MR 위치를 이어받지 않음)
  });
});

test.describe("A08/A13 비공개곡 관리와 권리 처리 기록", () => {
  test("운영자 보완 요청(사유 필수) → MY에서 상태·사유 확인 → 보완 제출, 새로고침 후에도 유지", async ({ page }) => {
    await page.goto("/admin");
    await v(page.getByTestId("reject-s1012")).click();
    await expect(v(page.getByText("보완 요청 사유를 적어 주세요. 창작자에게 그대로 보여요."))).toBeVisible();
    await v(page.getByTestId("reason-s1012")).fill("생성 당시 유료 플랜 영수증 사본이 필요해요");
    await v(page.getByTestId("reject-s1012")).click();
    await expect(v(page.getByTestId("rights-history"))).toContainText("권리 확인 대기 → 보완 요청됨, 생성 당시 유료 플랜 영수증 사본이 필요해요");
    await page.reload();
    await expect(v(page.getByTestId("rights-history"))).toContainText("보완 요청됨, 생성 당시 유료 플랜 영수증 사본이 필요해요");

    await page.goto("/login");
    await v(page.getByTestId("demo-login")).click();
    await expect(v(page.getByText("보완 요청을 받아 비공개예요"))).toBeVisible();
    await v(page.getByTestId("my-song-1012")).click();
    await expect(page).toHaveURL(/\/my\/songs\/s1012$/);
    await expect(v(page.getByTestId("my-song-state"))).toHaveText("보완 요청을 받아 비공개예요");
    await expect(v(page.getByTestId("my-song-reason"))).toContainText("생성 당시 유료 플랜 영수증 사본이 필요해요");
    await v(page.getByTestId("fix-open")).click();
    await v(page.getByTestId("fix-submit")).click();
    await expect(v(page.getByText("무엇을 보완했는지 적어 주세요. 운영자가 확인할 때 봐요."))).toBeVisible();
    await v(page.getByTestId("fix-aiPlan")).fill("유료 플랜(영수증 사본 제출)");
    await v(page.getByTestId("fix-reason")).fill("영수증 사본 첨부 예정, 플랜명 정정");
    await v(page.getByTestId("fix-submit")).click();
    await expect(v(page.getByTestId("my-song-msg"))).toContainText("보완 내용을 제출했어요");
    await expect(v(page.getByTestId("my-song-state"))).toHaveText("권리 확인 대기 중이라 비공개예요");
    await page.reload();
    await expect(v(page.getByTestId("my-song-log"))).toContainText("보완 요청됨 → 권리 확인 대기");
    await expect(v(page.getByTestId("my-song-log"))).toContainText("영수증 사본 첨부 예정");
    // 공개 화면에는 여전히 나오지 않는다
    await page.goto("/explore?q=그네");
    await expect(v(page.getByText("조건에 맞는 곡이 없어요."))).toBeVisible();
  });

  test("곡 등록 → 내 곡 상태 보기(비로그인 시 시연 계정으로 계속) → 운영자 확인 후 공개, 기록 유지", async ({ page }) => {
    await page.goto("/upload");
    await v(page.getByTestId("audio-file")).setInputFiles(path.join(process.cwd(), "public/demo-audio/tone-1003.mp3"));
    await expect(v(page.getByTestId("audio-result"))).toContainText("검사 통과");
    const longTitle = "아주 긴 제목을 가진 시연용 노래 한 곡이 목록에서 어떻게 보이는지";
    await v(page.getByTestId("title")).fill(longTitle);
    await v(page.getByTestId("genre")).selectOption("인디");
    await v(page.getByTestId("lyrics")).fill("첫 줄\n둘째 줄");
    await v(page.getByTestId("ai-tool")).fill("AI 음악 생성 도구 C");
    await v(page.getByTestId("ai-plan")).fill("유료 플랜");
    await v(page.getByTestId("rights-agree")).check();
    await v(page.getByTestId("submit-song")).click();
    await expect(v(page.getByText("(이 브라우저 시각)"))).toBeVisible();
    await v(page.getByTestId("go-my-song")).click();
    await v(page.getByTestId("demo-login-inline")).click();
    await expect(v(page.getByTestId("my-song-state"))).toHaveText("권리 확인 대기 중이라 비공개예요");
    const id = page.url().split("/").pop()!;

    await page.goto("/admin");
    await v(page.getByTestId(`confirm-${id}`)).click();
    await expect(v(page.getByTestId("rights-history"))).toContainText("권리 확인 대기 → 확인 완료");
    await page.goto(`/my/songs/${id}`);
    await expect(v(page.getByTestId("my-song-state"))).toHaveText("공개 중");
    await page.goto("/explore?q=아주 긴 제목");
    const row = v(page.locator('[data-testid^="explore-row-"]')).first();
    await expect(row).toBeVisible();
    const fits = await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits, "긴 제목도 행 밖으로 넘치지 않음").toBe(true);
    await page.goto(`/songs/${id}`);
    await expect(v(page.getByRole("heading", { name: longTitle }))).toBeVisible();
  });
});

test.describe("A09 챌린지 초안 수정", () => {
  test("초안 제목·보상을 바꾸면 새로고침 뒤에도 유지, 모집 중에는 제목·보상 필드가 없다", async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/challenges/ch2");
    await v(page.getByTestId("ch-edit-open")).click();
    await v(page.getByTestId("ed-title")).fill("첫눈 예보 겨울 커버 (수정)");
    await v(page.getByTestId("ed-reward")).fill("선정작 크레딧 표기");
    await v(page.getByRole("button", { name: "저장" })).click();
    await page.reload();
    await expect(v(page.getByRole("heading", { name: "첫눈 예보 겨울 커버 (수정)" }))).toBeVisible();
    await expect(v(page.getByText("선정작 크레딧 표기"))).toBeVisible();

    await page.goto("/challenges/ch1");
    await v(page.getByTestId("as-owner")).check();
    await v(page.getByTestId("ch-edit-open")).click();
    await expect(v(page.getByTestId("ed-desc"))).toBeVisible();
    await expect(page.getByTestId("ed-title")).toHaveCount(0);
    await expect(page.getByTestId("ed-reward")).toHaveCount(0);
  });
});

test.describe("A10 데모 설명의 사실성", () => {
  test("저장 범위·알림 미발송·테스트 톤·시각 출처를 실제 동작대로 안내한다", async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/songs/s1008");
    await expect(page.locator("header .tag-demo")).toHaveAttribute("title", /이 브라우저에만 저장/);
    await expect(v(page.getByText(/테스트 톤\(사인파\)이 재생돼요/))).toBeVisible();
    await expect(v(page.getByText(/시연 데이터 고정값/))).toBeVisible();
    await expect(page.getByText("서버 등록시각")).toHaveCount(0);
    await page.goto("/songs/s1008/sing");
    await submitCover(page, "https://youtu.be/AuditNotic1");
    await expect(v(page.getByText(/실제 알림을 보내지 않아요/))).toBeVisible();
    await page.goto("/notifications");
    await expect(v(page.getByText(/알림을 만들거나 보내지 않아요/))).toBeVisible();
  });
});

test.describe("A11 SNS 채널 주소 거부", () => {
  test("검수 재현값 @AuditChannel은 거부된다", async ({ page }) => {
    await page.goto("/songs/s1008/sing");
    await submitCover(page, "https://www.youtube.com/@AuditChannel");
    await expect(v(page.getByText(/영상 하나의 주소를 넣어 주세요/))).toBeVisible();
    const st = await demoState(page);
    expect(st?.covers?.some((c: { url: string }) => c.url.includes("AuditChannel")) ?? false).toBe(false);
  });
});

test.describe("A14 플레이어 오류 안내", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("모바일에서 실패 원인을 잘림 없이 읽고, 복구 후 다시 시도가 성공한다", async ({ page, expectFailure }) => {
    expectFailure(/\/demo-audio\/tone-\d+\.mp3$/);
    await page.goto("/");
    const dockTop = await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top);
    await page.route("**/demo-audio/*.mp3", (r) => r.abort());
    await page.getByTestId("mini-play").click();
    const st = page.getByTestId("player-status");
    await expect(st).toHaveText("음원을 불러오지 못했어요", { timeout: 10_000 });
    const clipped = await st.evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    expect(clipped, "오류 문구가 잘리지 않음").toBe(false);
    await expect(page.getByTestId("player-live")).toHaveText(/네트워크 연결을 확인하고 '다시 시도'를 눌러 주세요/);
    await expect(page.getByTestId("mini-play")).toHaveText(/다시 시도/);
    expect(await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top)).toBe(dockTop); // 도크 높이 변화 없음
    await page.unroute("**/demo-audio/*.mp3");
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
  });
});
