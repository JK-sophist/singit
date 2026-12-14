import path from "node:path";
import { expect, test } from "./fixtures";

test("첫 커버 등록: URL 검증 후 곡 상태가 실제로 바뀐다", async ({ page }) => {
  await page.goto("/songs/s1007/sing");
  const url = page.getByTestId("sns-url");
  await url.fill("http://www.youtube.com/watch?v=x");
  await page.getByTestId("submit-cover").click();
  await expect(page.getByText("https://로 시작하는 주소만 등록할 수 있어요.")).toBeVisible();
  await expect(page.getByText("확인 항목에 동의해야 등록할 수 있어요.")).toBeVisible();
  await url.fill("https://evil.example.com/v/1");
  await page.getByTestId("agree").check();
  await page.getByTestId("submit-cover").click();
  await expect(page.getByText("YouTube, Instagram, TikTok 영상 주소만 등록할 수 있어요.")).toBeVisible();
  await url.fill("https://youtu.be/MyFirstCovr");
  await page.getByTestId("submit-cover").click();
  await expect(page.getByRole("heading", { name: "커버를 등록했어요" })).toBeVisible();
  await expect(page.getByText("첫눈 예보의 첫 목소리로 기록됐어요.")).toBeVisible();

  await page.getByTestId("go-song").click();
  await expect(page.getByText("커버 모집 중, 목소리 1")).toBeVisible();
  // 홈의 첫 커버 대기 목록에서 빠진다
  await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "홈", exact: true }).click();
  await expect(page.getByTestId("song-row-1008")).toBeVisible();
  await expect(page.getByTestId("song-row-1007")).toHaveCount(0);
});

test("모집 마감 곡은 커버를 받지 않는다", async ({ page }) => {
  await page.goto("/songs/s1006/sing");
  await expect(page.getByText("창작자가 커버 모집을 마감했어요.")).toBeVisible();
  await expect(page.getByTestId("submit-cover")).toHaveCount(0);
});

test("곡 등록: 파일 검증, 동일 해시 경고, 권리 확인 전 비공개", async ({ page }) => {
  await page.goto("/upload");
  const file = page.getByTestId("audio-file");
  await file.setInputFiles({ name: "fake.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("<html>not audio</html>") });
  await expect(page.getByTestId("audio-result")).toContainText("음원 형식이 아니에요");

  await file.setInputFiles(path.join(process.cwd(), "public/demo-audio/tone-1005.mp3"));
  await expect(page.getByTestId("audio-result")).toContainText("검사 통과");
  await expect(page.getByTestId("audio-result")).toContainText("226e7cf7305174845de6100d984ce0d36941a6f223f3ee03ff9e480cd9a3f263");
  await expect(page.getByTestId("dup-warning")).toContainText("권리 판정은 아니에요");

  await page.getByTestId("submit-song").click();
  await expect(page.getByText("곡 제목을 입력하세요.")).toBeVisible();
  await expect(page.getByText("사용한 AI 도구 이름을 입력하세요.")).toBeVisible();

  await page.getByTestId("title").fill("테스트 자장가");
  await page.getByTestId("genre").selectOption("발라드");
  await page.getByTestId("lyrics").fill("잘 자라 우리 테스트\n꿈속에서 만나");
  await page.getByTestId("ai-tool").fill("AI 음악 생성 도구 C");
  await page.getByTestId("ai-plan").fill("유료 플랜");
  await page.getByTestId("rights-agree").check();
  await page.getByTestId("submit-song").click();
  await expect(page.getByRole("heading", { name: "등록을 받았어요" })).toBeVisible();
  await expect(page.getByTestId("upload-sha")).toHaveText("226e7cf7305174845de6100d984ce0d36941a6f223f3ee03ff9e480cd9a3f263");

  // 공개 목록에는 나오지 않는다
  await page.goto("/explore?q=테스트 자장가");
  await expect(page.getByText("조건에 맞는 곡이 없어요.")).toBeVisible();
});

test("챌린지: 마감된 챌린지를 창작자 시점에서 선정 완료로 전이", async ({ page }) => {
  await page.goto("/challenges/ch3");
  await expect(page.getByTestId("owner-panel")).toHaveCount(0);
  await page.goto("/challenges/ch1");
  await page.getByTestId("as-owner").check();
  await expect(page.getByTestId("to-closed")).toBeVisible();
  await expect(page.getByTestId("to-selected")).toHaveCount(0); // open → selected 직접 전이 없음
  await page.getByTestId("to-closed").click();
  await expect(page.getByTestId("ch-msg")).toHaveText("'마감, 선정 대기' 상태로 바꿨어요.");
  await page.getByTestId("to-selected").click();
  await expect(page.getByTestId("ch-msg")).toHaveText("선정할 참여작을 하나 이상 고르세요.");
  await page.getByRole("checkbox", { name: "민트보이스 참여작 선정" }).check();
  await page.getByTestId("to-selected").click();
  await expect(page.getByTestId("ch-msg")).toHaveText("'선정 완료' 상태로 바꿨어요.");
  await expect(page.getByTestId("entries").getByText("선정")).toBeVisible();
  await expect(page.getByText("SINGIT이 지급을 확인한 것은 아니에요.")).toBeVisible();
});

test("챌린지 생성: 작성 중으로 저장 후 공개", async ({ page }) => {
  await page.goto("/challenges/new");
  await page.getByTestId("ch-title").fill("봄날 커버 모음");
  await page.getByTestId("ch-deadline").fill("2027-03-01");
  await page.getByTestId("ch-save-draft").click();
  await expect(page.getByText("작성 중").first()).toBeVisible();
  await page.getByTestId("to-open").click();
  await expect(page.locator('[data-status="open"]').first()).toBeVisible();
});

test("곡 신고 접수", async ({ page }) => {
  await page.goto("/songs/s1002");
  await page.getByTestId("report-open").click();
  const sheet = page.getByTestId("report-sheet");
  await sheet.getByRole("button", { name: "신고 접수" }).click();
  await expect(sheet.getByText("신고 사유를 고르세요.")).toBeVisible();
  await sheet.getByLabel("스팸").check();
  await sheet.getByRole("button", { name: "신고 접수" }).click();
  await expect(sheet.getByText("신고를 접수했어요.")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText("스팸, 곡 네온 산책")).toBeVisible();
});

test("운영자: 커버 신고 게시중단은 감사 로그에 남는다", async ({ page }) => {
  await page.goto("/admin");
  const card = page.getByTestId("report-r1");
  await card.getByRole("button", { name: "게시중단" }).click();
  await expect(card.getByText("게시중단 결정")).toBeVisible();
});

test("증명: TEST 표시, 결제 비활성", async ({ page }) => {
  await page.goto("/proof");
  await expect(page.getByRole("button", { name: /결제하고 발급/ })).toBeDisabled();
  await page.getByTestId("issue-test").click();
  const cert = page.getByTestId("test-cert");
  await expect(cert).toContainText("TEST 증명서 — 법적 효력 없음");
  await expect(cert).toContainText("외부 타임스탬프");
  await expect(cert).toContainText("없음 (미연동)");
});

test("로그인 후 MY: 등록곡·참여작·예약·증명 이력", async ({ page }) => {
  await page.goto("/my");
  await expect(page.getByRole("link", { name: "로그인" }).last()).toBeVisible();
  await page.goto("/login");
  await page.getByTestId("demo-login").click();
  await expect(page).toHaveURL(/\/my/);
  await expect(page.getByText("거꾸로 타는 그네")).toBeVisible();
  await expect(page.getByText("권리 확인 대기 중이라 비공개예요")).toBeVisible();
  await page.getByRole("button", { name: /참여작/ }).click();
  await expect(page.locator("main").getByText("엄마의 라디오")).toBeVisible();
  await page.getByRole("button", { name: /증명 이력/ }).click();
  await expect(page.getByText("TEST 증명서").first()).toBeVisible();
});

test("탐색: 번호·검색어·필터", async ({ page }) => {
  await page.goto("/explore");
  await page.getByLabel("검색어").fill("1005");
  await expect(page.getByTestId("explore-row-1005")).toBeVisible();
  await expect(page.getByTestId("explore-row-1001")).toHaveCount(0);
  await page.getByLabel("검색어").fill("달무리");
  await expect(page.getByTestId("explore-row-1004")).toBeVisible();
  await page.getByLabel("검색어").fill("");
  await page.getByLabel("커버 상태").selectOption("closed");
  await expect(page.getByTestId("explore-row-1006")).toBeVisible();
  await expect(page.getByTestId("explore-row-1005")).toHaveCount(0);
});
