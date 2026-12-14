// 검수 수정 증거 캡처: node scripts/capture-audit-fixes.mjs [baseURL] [outDir]
// docs/audit/CODEX_AUDIT.md의 재현 경로를 수정 후 빌드에서 다시 밟고 결과 화면을 저장한다.
// 각 시나리오는 새 브라우저 context(빈 localStorage)에서 시작한다. 외부 SNS 주소로는 접속하지 않는다.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const base = process.argv[2] ?? "http://127.0.0.1:3200";
const out = process.argv[3] ?? "docs/audit/fix-screenshots";
const NOW = new Date("2026-12-14T12:00:00+09:00");
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const log = [];

async function scenario(name, vp, fn, { fullPage = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "ko-KR" });
  await ctx.route(/^https:\/\/(youtu\.be|www\.youtube\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "stub" }));
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(`pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errs.push(`console ${m.text()}`));
  await page.clock.setFixedTime(NOW);
  const vis = (l) => l.filter({ visible: true });
  try {
    await fn(page, vis);
    await page.evaluate(() => document.fonts.ready);
    // 전체 페이지 캡처는 맨 위에서 찍는다(스크롤된 상태면 고정 헤더가 중간에 겹쳐 찍힌다)
    if (fullPage) await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${out}/${name}-${vp.width}x${vp.height}.png`, fullPage });
    log.push(`${name}: ok${errs.length ? ` (브라우저 오류 ${errs.length}: ${errs.join(" | ")})` : ""}`);
  } catch (e) {
    log.push(`${name}: 실패 ${e.message.split("\n")[0]}`);
  }
  await ctx.close();
}

const M = { width: 390, height: 844 };
const S = { width: 360, height: 800 };
const fill = async (page, vis, url) => {
  await vis(page.getByTestId("sns-url")).fill(url);
  await vis(page.getByTestId("agree")).check();
  await vis(page.getByTestId("submit-cover")).click();
};

await scenario("A01-challenge-context-kept", M, async (page, vis) => {
  await page.goto(`${base}/challenges/ch1`);
  await vis(page.getByTestId("join-challenge")).click();
  await vis(page.getByTestId("challenge-select")).scrollIntoViewIfNeeded();
}, { fullPage: true });
await scenario("A01-challenge-joined", M, async (page, vis) => {
  await page.goto(`${base}/challenges/ch1`);
  await vis(page.getByTestId("join-challenge")).click();
  await page.waitForURL(/\/sing\?challenge=ch1$/);
  log.push(`A01: 참여 링크 이동 URL = ${new URL(page.url()).pathname + new URL(page.url()).search}, 선택값 = ${await vis(page.getByTestId("challenge-select")).inputValue()}`);
  await fill(page, vis, "https://youtu.be/AuditChall1");
  await vis(page.getByTestId("joined-challenge")).waitFor();
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("singit-demo-v3") ?? "{}").state);
  const c = st.covers.find((x) => x.url.includes("AuditChall1"));
  log.push(`A01: 저장 커버 challengeId = ${c?.challengeId}, source = ${c?.source}`);
});
await scenario("A01-wrong-challenge-blocked", M, async (page, vis) => {
  await page.goto(`${base}/songs/s1004/sing?challenge=ch4`);
  await fill(page, vis, "https://youtu.be/AuditWrong1");
  await vis(page.getByTestId("challenge-select")).scrollIntoViewIfNeeded();
}, { fullPage: true });
await scenario("A02-song-takedown-hidden", M, async (page, vis) => {
  await page.goto(`${base}/songs/s1002`);
  await vis(page.getByTestId("report-open")).click();
  const sheet = vis(page.getByTestId("report-sheet"));
  await sheet.getByLabel("스팸").check();
  await sheet.getByRole("button", { name: "신고 접수" }).click();
  await page.goto(`${base}/admin`);
  await vis(page.locator('[data-testid^="report-r-"]')).filter({ hasText: "네온 산책" }).getByRole("button", { name: "게시중단" }).click();
  await page.goto(`${base}/explore?q=네온`);
  await page.waitForTimeout(300);
  log.push(`A02: 게시중단 후 '네온' 검색 결과 행 수 = ${await vis(page.getByTestId("explore-title")).count()}`);
  await page.screenshot({ path: `${out}/A02-song-takedown-search-${M.width}x${M.height}.png` });
  await page.goto(`${base}/songs/s1002`);
});
await scenario("A03-empty-deadline-error", M, async (page, vis) => {
  await page.goto(`${base}/challenges/ch2`);
  await vis(page.getByTestId("ch-edit-open")).click();
  await vis(page.getByTestId("ed-dl")).fill("");
  await vis(page.getByRole("button", { name: "저장" })).click();
  await vis(page.getByText("마감일을 고르세요.")).waitFor();
});
await scenario("A04-past-deadline-closed", M, async (page, vis) => {
  await page.clock.setFixedTime(new Date("2027-02-01T00:00:01+09:00"));
  await page.goto(`${base}/challenges/ch1`);
  await vis(page.getByTestId("join-closed")).scrollIntoViewIfNeeded();
}, { fullPage: true });
await scenario("A05-cover-video-link", M, async (page, vis) => {
  await page.goto(`${base}/songs/s1007/sing`);
  await fill(page, vis, "https://www.youtube.com/watch?v=AuditVideo1");
  await vis(page.getByTestId("go-song")).click();
  await vis(page.getByTestId("cover-video-link")).scrollIntoViewIfNeeded();
});
await scenario("A06-pause-keeps-track", M, async (page, vis) => {
  await page.goto(`${base}/`);
  await page.getByTestId("mini-play").click();
  await page.getByTestId("mini-play").filter({ hasText: "일시정지" }).waitFor({ timeout: 10000 });
  await vis(page.getByTestId("song-row-1007")).click();
  await page.waitForTimeout(500);
  await page.getByTestId("mini-play").click();
  await page.getByTestId("play-selected").waitFor();
});
await scenario("A07-mr-global-player", M, async (page, vis) => {
  await page.goto(`${base}/songs/s1005`);
  await vis(page.getByTestId("detail-mr")).click();
  await page.getByTestId("mini-mode").waitFor();
  await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "탐색" }).click();
  await page.waitForURL(/explore/);
  await vis(page.getByRole("heading", { name: "곡 찾기" })).waitFor();
  const audios = await page.evaluate(() => [...document.querySelectorAll("audio")].map((a) => ({ global: a.dataset.singitPlayer === "global", src: a.currentSrc.replace(location.origin, ""), paused: a.paused, currentTime: +a.currentTime.toFixed(3), readyState: a.readyState })));
  log.push(`A07: 탐색 이동 후 문서 전체 audio = ${JSON.stringify(audios)}, 하단 모드 표시 = ${await page.getByTestId("mini-mode").textContent()}`);
});
await scenario("A08-my-private-song-rejected", M, async (page, vis) => {
  await page.goto(`${base}/admin`);
  await vis(page.getByTestId("reason-s1012")).fill("생성 당시 유료 플랜 증빙이 필요해요");
  await vis(page.getByTestId("reject-s1012")).click();
  await page.goto(`${base}/login`);
  await vis(page.getByTestId("demo-login")).click();
  await vis(page.getByTestId("my-song-1012")).click();
  await vis(page.getByTestId("my-song-reason")).waitFor();
}, { fullPage: true });
await scenario("R02-open-description-only", M, async (page, vis) => {
  await page.goto(`${base}/challenges/ch1`);
  await vis(page.getByTestId("as-owner")).check();
  await vis(page.getByTestId("ch-edit-open")).click();
  await vis(page.getByTestId("ed-desc")).fill("설명만 바꿔요");
  await vis(page.getByRole("button", { name: "저장" })).click();
  await vis(page.getByTestId("ch-msg")).filter({ hasText: "수정했어요." }).waitFor();
  await page.reload();
  await vis(page.getByText("설명만 바꿔요")).waitFor();
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("singit-demo-v3") ?? "{}").state);
  const ch = st.challenges.find((x) => x.id === "ch1");
  log.push(`R02: 새로고침 후 ch1 description = ${ch.description}, deadline = ${ch.deadline}`);
  await vis(page.getByText("설명만 바꿔요")).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -160));
});
await scenario("A09-draft-edit-fields", M, async (page, vis) => {
  await page.goto(`${base}/challenges/ch2`);
  await vis(page.getByTestId("ch-edit-open")).click();
  await vis(page.getByTestId("ch-edit")).scrollIntoViewIfNeeded();
}, { fullPage: true });
await scenario("A10-cover-success-notice", M, async (page, vis) => {
  await page.goto(`${base}/songs/s1008/sing`);
  await fill(page, vis, "https://youtu.be/AuditNotic1");
});
await scenario("A10-upload-success", M, async (page, vis) => {
  await page.goto(`${base}/upload`);
  await vis(page.getByTestId("audio-file")).setInputFiles(path.join(process.cwd(), "public/demo-audio/tone-1003.mp3"));
  await vis(page.getByTestId("audio-result")).filter({ hasText: "검사 통과" }).waitFor();
  await vis(page.getByTestId("title")).fill("검수 확인용 노래");
  await vis(page.getByTestId("genre")).selectOption("인디");
  await vis(page.getByTestId("lyrics")).fill("첫 줄");
  await vis(page.getByTestId("ai-tool")).fill("AI 도구");
  await vis(page.getByTestId("ai-plan")).fill("유료 플랜");
  await vis(page.getByTestId("rights-agree")).check();
  await vis(page.getByTestId("submit-song")).click();
  await vis(page.getByTestId("go-my-song")).waitFor();
});
await scenario("A11-channel-url-rejected", M, async (page, vis) => {
  await page.goto(`${base}/songs/s1008/sing`);
  await fill(page, vis, "https://www.youtube.com/@AuditChannel");
  await vis(page.getByTestId("sns-url")).scrollIntoViewIfNeeded();
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("singit-demo-v3") ?? "{}").state);
  log.push(`A11: @AuditChannel 저장 커버 수 = ${(st?.covers ?? []).filter((c) => c.url.includes("AuditChannel")).length}`);
});
for (const vp of [S, M, { width: 430, height: 932 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
  await scenario("A12-explore", vp, async (page, vis) => {
    await page.goto(`${base}/explore`);
    await vis(page.getByTestId("explore-title")).first().waitFor();
    const titles = await vis(page.getByTestId("explore-title")).evaluateAll((els) => els.slice(0, 4).map((e) => `${e.textContent} ${e.scrollWidth}/${e.clientWidth}w ${e.scrollHeight}/${e.clientHeight}h`));
    log.push(`A12 ${vp.width}: 제목 내용/표시 크기 ${titles.join(" | ")}`);
  });
}
await scenario("A13-rights-history", M, async (page, vis) => {
  await page.goto(`${base}/admin`);
  await vis(page.getByTestId("confirm-s1012")).click();
  await vis(page.getByTestId("rights-history")).scrollIntoViewIfNeeded();
});
await scenario("A14-audio-error", S, async (page) => {
  await page.route("**/demo-audio/*.mp3", (r) => r.abort());
  await page.goto(`${base}/`);
  await page.getByTestId("mini-play").click();
  const status = page.getByTestId("player-status").filter({ hasText: "불러오지 못했어요" });
  await status.waitFor({ timeout: 10000 });
  const m = await status.evaluate((el) => ({ text: el.textContent, scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight }));
  const live = await page.getByTestId("player-live").textContent();
  log.push(`A14: 표시 ${JSON.stringify(m)} / 스크린리더 안내 "${live}"`);
});

await browser.close();
const summary = [`대상 ${base} · 기준 시각 ${NOW.toISOString()} · ${new Date().toISOString()} 실행`, ...log].join("\n");
await writeFile(`${out}/capture-log.txt`, summary + "\n");
console.log(summary);
