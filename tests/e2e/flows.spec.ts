import path from "node:path";
import { addCover, asDemo, loginAs, newChallenge, newUser, publicSong, uniqueMp3, uploadSong, youtubeUrl } from "../support/api";
import { demoEmail, demoPassword } from "../support/env";
import { expect, test } from "./fixtures";

test("첫 커버 등록: URL 검증 후 곡 상태가 실제로 바뀐다", async ({ page }) => {
  // 공유 시연 데이터를 바꾸지 않도록 이 테스트만의 공개 곡(커버 0)을 만든다
  const creator = await newUser("창작");
  const song = await publicSong(creator, { title: "검사용 첫눈" });
  const singer = await newUser("가창");
  await loginAs(page, singer);
  await page.goto(`/songs/${song.id}/sing`);
  const url = page.getByTestId("sns-url");
  await url.fill("http://www.youtube.com/watch?v=x");
  await page.getByTestId("submit-cover").click();
  await expect(page.getByText("https://로 시작하는 주소만 등록할 수 있어요.")).toBeVisible();
  await expect(page.getByText("확인 항목에 동의해야 등록할 수 있어요.")).toBeVisible();
  await url.fill("https://evil.example.com/v/1");
  await page.getByTestId("agree").check();
  await page.getByTestId("submit-cover").click();
  await expect(page.getByText("YouTube, Instagram, TikTok 영상 주소만 등록할 수 있어요.")).toBeVisible();
  await url.fill(youtubeUrl());
  await page.getByTestId("submit-cover").click();
  await expect(page.getByRole("heading", { name: "커버를 등록했어요" })).toBeVisible();
  await expect(page.getByText("검사용 첫눈의 첫 목소리로 기록됐어요.")).toBeVisible();

  await page.getByTestId("go-song").click();
  await expect(page.getByText("커버 모집 중, 목소리 1")).toBeVisible();
  // 홈의 첫 커버 대기 목록에서 빠진다(서버 데이터 기준, 새로고침 후에도)
  await page.goto("/");
  await expect(page.getByTestId("song-row-1008")).toBeVisible();
  await expect(page.getByTestId(`song-row-${song.number}`)).toHaveCount(0);
  // 창작자에게 알림이 간다
  const notes = await creator.api.get<{ text: string }[]>("/api/me/notifications");
  expect(notes.map((n) => n.text).join("\n")).toContain("검사용 첫눈");
});

test("모집 마감 곡은 커버를 받지 않는다", async ({ page }) => {
  await page.goto("/songs/s1006/sing");
  await expect(page.getByText("창작자가 커버 모집을 마감했어요.")).toBeVisible();
  await expect(page.getByTestId("submit-cover")).toHaveCount(0);
});

test("곡 등록: 파일 검증, 동일 해시 경고, 권리 확인 전 비공개", async ({ page }) => {
  await page.goto("/upload");
  await expect(page.getByTestId("login-required")).toBeVisible(); // 비로그인은 등록 폼 대신 로그인 안내
  await loginAs(page, await newUser("등록"));
  await page.goto("/upload");
  const file = page.getByTestId("audio-file");
  await file.setInputFiles({ name: "fake.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("<html>not audio</html>") });
  await expect(page.getByTestId("audio-result")).toContainText("음원 형식이 아니에요");

  await file.setInputFiles(path.join(process.cwd(), "demo/media/tone-1005.mp3"));
  await expect(page.getByTestId("audio-result")).toContainText("검사 통과");
  await expect(page.getByTestId("audio-result")).toContainText("226e7cf7305174845de6100d984ce0d36941a6f223f3ee03ff9e480cd9a3f263");
  await expect(page.getByTestId("dup-warning")).toContainText("권리 판정은 아니에요");

  await page.getByTestId("submit-song").click();
  await expect(page.getByText("곡 제목을 입력하세요.")).toBeVisible();
  await expect(page.getByText("사용한 AI 도구 이름을 입력하세요.")).toBeVisible();
  await expect(page.getByText("MR 파일을 고르세요. 가창자가 MR에 맞춰 불러요.")).toBeVisible(); // MR 필수(D-53)
  await page.getByTestId("upload-mr-file").setInputFiles({ name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1004) });
  await expect(page.getByTestId("upload-mr-result")).toContainText("검사 통과");

  await page.getByTestId("title").fill("테스트 자장가");
  await page.getByTestId("genre").selectOption("발라드");
  await page.getByTestId("lyrics").fill("잘 자라 우리 테스트\n꿈속에서 만나");
  await page.getByTestId("ai-tool").fill("AI 음악 생성 도구 C");
  await page.getByTestId("ai-plan").fill("유료 플랜");
  await page.getByTestId("rights-agree").check();
  await page.getByTestId("submit-song").click();
  await expect(page.getByRole("heading", { name: "등록을 받았어요" })).toBeVisible();
  await expect(page.getByTestId("upload-sha")).toHaveText("226e7cf7305174845de6100d984ce0d36941a6f223f3ee03ff9e480cd9a3f263");
  await expect(page.getByTestId("dup-registered")).toBeVisible(); // 서버도 동일 해시를 확인해 운영자 검토로 보냄

  // 공개 목록에는 나오지 않는다
  await page.goto("/explore?q=테스트 자장가");
  await expect(page.getByText("조건에 맞는 곡이 없어요.")).toBeVisible();
});

test("챌린지: 마감된 챌린지를 창작자 시점에서 선정 완료로 전이", async ({ page }) => {
  await page.goto("/challenges/ch3");
  await expect(page.getByRole("heading", { name: "밤의 편의점, 당신의 해석" })).toBeVisible();
  await expect(page.getByTestId("owner-panel")).toHaveCount(0); // 개최자가 아니면 관리 화면이 없다
  const owner = await newUser("개최");
  const song = await publicSong(owner);
  const ch = await newChallenge(owner, song.id, { reward: "커피 쿠폰(당사자 직접)" });
  const singer = await newUser("민트");
  await addCover(singer, song.id, ch.id);
  await loginAs(page, owner);
  await page.goto(`/challenges/${ch.id}`);
  await expect(page.getByTestId("to-closed")).toBeVisible();
  await expect(page.getByTestId("to-selected")).toHaveCount(0); // open → selected 직접 전이 없음
  await page.getByTestId("to-closed").click();
  await expect(page.getByTestId("ch-msg")).toHaveText("'마감, 선정 대기' 상태로 바꿨어요.");
  await page.getByTestId("to-selected").click();
  await expect(page.getByTestId("ch-msg")).toHaveText("선정할 참여작을 하나 이상 고르세요.");
  await page.getByRole("checkbox", { name: `${singer.name} 참여작 선정` }).check();
  await page.getByTestId("to-selected").click();
  await expect(page.getByTestId("ch-msg")).toHaveText("'선정 완료' 상태로 바꿨어요.");
  await expect(page.getByTestId("entries").getByText("선정")).toBeVisible();
  await expect(page.getByText("SINGIT이 지급을 확인한 것은 아니에요.")).toBeVisible();
  // 새로고침해도 서버에 저장돼 있다
  await page.reload();
  await expect(page.getByTestId("entries").getByText("선정")).toBeVisible();
  // 선정된 가창자에게 알림
  const notes = await singer.api.get<{ text: string }[]>("/api/me/notifications");
  expect(notes.length).toBeGreaterThan(0);
});

test("챌린지 생성: 작성 중으로 저장 후 공개", async ({ page }) => {
  const owner = await newUser("개최");
  await publicSong(owner);
  await loginAs(page, owner);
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
  await expect(page.getByTestId("report-sheet").getByTestId("login-required")).toBeVisible();
  await page.keyboard.press("Escape");
  await loginAs(page, await newUser("신고"));
  await page.goto("/songs/s1002");
  await page.getByTestId("report-open").click();
  const sheet = page.getByTestId("report-sheet");
  await sheet.getByRole("button", { name: "신고 접수" }).click();
  await expect(sheet.getByText("신고 사유를 고르세요.")).toBeVisible();
  await sheet.getByLabel("스팸").check();
  await sheet.getByRole("button", { name: "신고 접수" }).click();
  await expect(sheet.getByText("신고를 접수했어요.")).toBeVisible();
  await loginAs(page, "demoadmin");
  await page.goto("/admin");
  await expect(page.getByText("스팸, 곡 네온 산책").first()).toBeVisible();
});

test("운영자: 커버 신고 게시중단은 감사 로그에 남는다", async ({ page }) => {
  const creator = await newUser("창작");
  const song = await publicSong(creator);
  const singer = await newUser("가창");
  const cover = await addCover(singer, song.id);
  const reporter = await newUser("신고");
  const report = await reporter.api.post<{ id: string }>("/api/reports", { targetType: "cover", targetId: cover.id, reason: "스팸", detail: "" });
  // 일반 사용자는 운영자 화면을 볼 수 없다
  await loginAs(page, reporter);
  await page.goto("/admin");
  await expect(page.getByText("운영자만 볼 수 있는 화면이에요.")).toBeVisible();
  await loginAs(page, "demoadmin");
  await page.goto("/admin");
  const card = page.getByTestId(`report-${report.id}`);
  // 게시중단은 사유가 필요하다(검수 P2-05): 사유 없이는 확정 버튼이 꺼져 있다
  await card.getByRole("button", { name: "게시중단", exact: true }).click();
  await expect(card.getByRole("button", { name: "게시중단 확정" })).toBeDisabled();
  await card.getByLabel("게시중단 사유").fill("광고성 스팸 영상 확인");
  await card.getByRole("button", { name: "게시중단 확정" }).click();
  await expect(card).toHaveCount(1);
  await expect(card.getByText(/게시중단/).first()).toBeVisible();
  await expect(card.getByText(/운영자.*게시중단/)).toBeVisible();
  // 서버 감사 로그에 남는다
  const admin = await asDemo("demoadmin");
  const logs = await admin.get<{ logs: { action: string; targetId: string }[] }>(`/api/admin/logs?targetType=cover`);
  expect(logs.logs.some((l) => l.targetId === cover.id)).toBe(true);
});

test("증명: TEST 표시, 결제 비활성", async ({ page }) => {
  const owner = await newUser("증명");
  await uploadSong(owner);
  await loginAs(page, owner);
  await page.goto("/proof");
  await expect(page.getByRole("button", { name: /결제하고 발급/ })).toBeDisabled();
  await page.getByTestId("issue-test").click();
  const cert = page.getByTestId("test-cert");
  await expect(cert).toContainText("TEST 증명서 — 법적 효력 없음");
  await expect(cert).toContainText("외부 타임스탬프");
  await expect(cert).toContainText("없음 (미연동)");
});

test("로그인 후 MY: 등록곡·참여작·예약·증명 이력", async ({ page, expectFailure }) => {
  expectFailure(/\/api\/auth\/login$/); // 틀린 비밀번호는 의도한 401
  await page.goto("/my");
  await expect(page.getByRole("link", { name: "로그인" }).last()).toBeVisible();
  await page.goto("/login?next=/my");
  await page.getByTestId("auth-email").fill(demoEmail("haneulsu"));
  await page.getByTestId("auth-password").fill("wrong-password-123");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-error")).toHaveText("이메일 또는 비밀번호가 맞지 않아요.");
  await page.getByTestId("auth-password").fill(demoPassword());
  await page.getByTestId("auth-submit").click();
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

test("내 곡 관리: 커버 모집 마감, 가사 수정이 서버에 저장되고 권리 확인된 곡은 MR이 고정된다", async ({ page }) => {
  const owner = await newUser("창작");
  const song = await publicSong(owner, { title: "관리 검사곡" });
  await loginAs(page, owner);
  await page.goto(`/my/songs/${song.id}`);
  await expect(page.getByTestId("my-song-state")).toHaveText("공개 중");
  await page.getByTestId("cover-policy").uncheck();
  await expect(page.getByTestId("song-settings-msg")).toHaveText("커버 모집을 마감했어요.");
  // 권리 확인이 끝난 곡은 MR 교체 입력이 없다(D-53)
  await expect(page.getByTestId("mr-locked")).toBeVisible();
  await expect(page.getByTestId("mr-file")).toHaveCount(0);
  await page.getByTestId("lyrics-open").click();
  await page.getByTestId("lyrics-text").fill("고친 첫 줄\n고친 둘째 줄");
  await page.getByTestId("lyrics-save").click();
  await expect(page.getByText("가사를 고쳤어요.")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("cover-policy")).not.toBeChecked();
  // 공개 화면: 모집 마감, MR 재생 가능, 고친 가사
  await page.goto(`/songs/${song.id}`);
  await expect(page.getByText("고친 첫 줄").first()).toBeVisible();
  await expect(page.getByTestId("detail-mr")).toBeEnabled();
  await page.goto(`/songs/${song.id}/sing`);
  await expect(page.getByText("창작자가 커버 모집을 마감했어요.")).toBeVisible();
});

test("내 곡 관리: 권리 확인 전에는 MR을 바꿀 수 있다", async ({ page }) => {
  const owner = await newUser("창작");
  const song = await uploadSong(owner, { title: "확인 전 MR 교체곡" });
  await loginAs(page, owner);
  await page.goto(`/my/songs/${song.id}`);
  await expect(page.getByText("MR 교체", { exact: true })).toBeVisible();
  await page.getByTestId("mr-file").setInputFiles({ name: "mr2.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1005) });
  await expect(page.getByTestId("song-settings-msg")).toHaveText("MR을 바꿨어요.");
});

test("http 주소로 들어온 다른 기기(crypto.subtle·clipboard 없음)에서도 원곡·MR 등록과 크레딧 복사가 된다", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "subtle", { value: undefined });
    Object.defineProperty(Navigator.prototype, "clipboard", { value: undefined });
  });
  await loginAs(page, await newUser("다른기기"));
  await page.goto("/upload");
  await page.getByTestId("audio-file").setInputFiles({ name: "song.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1002) });
  await expect(page.getByTestId("audio-result")).toContainText("등록할 때 서버가 확인해요");
  await page.getByLabel("MR 파일 (필수)").setInputFiles({ name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1003) });
  await page.getByTestId("title").fill("다른 기기 곡");
  await page.getByTestId("genre").selectOption("발라드");
  await page.getByTestId("lyrics").fill("첫 줄");
  await page.getByLabel("직접 만든 자작곡").check();
  await page.getByTestId("rights-agree").check();
  await page.getByTestId("submit-song").click();
  await expect(page.getByRole("heading", { name: "등록을 받았어요" })).toBeVisible();
  await expect(page.getByTestId("upload-sha")).toHaveText(/^[0-9a-f]{64}$/);

  const song = await publicSong(await newUser("복사"), { title: "복사 검사곡" });
  await page.goto(`/songs/${song.id}/sing`);
  await page.getByRole("button", { name: "복사", exact: true }).click();
  await expect(page.getByRole("button", { name: "복사됨" })).toBeVisible();
});
