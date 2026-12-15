/**
 * Phase 2 검수 대응(P2-01~05) 화면 증거: 홈과 바뀐 상태 화면을 5개 폭으로 캡처한다.
 * 실패 상태(저장 실패·권한 없음·남은 제재·동의 없음)를 포함한다. 콘솔·네트워크 실패는 '의도한 것'과 '예상 밖'으로 나눠 events.json에 남긴다.
 * 자격증명·쿠키·CSRF 토큰은 기록하지 않는다(URL과 상태 코드만).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { asDemo, client, loginAs, newUser, publicSong, type TestUser } from "../support/api";
import { insertPublicSongs } from "../support/db";

const OUT = process.env.CAPTURE_OUT ?? "docs/audit/phase2-fix/screens";
const VIEWPORTS = [
  { name: "m360", width: 360, height: 800, mobile: true },
  { name: "m390", width: 390, height: 844, mobile: true },
  { name: "m430", width: 430, height: 932, mobile: true },
  { name: "t768", width: 768, height: 1024, mobile: true },
  { name: "pc1440", width: 1440, height: 900, mobile: false },
] as const;

type Ev = { viewport: string; screen: string; kind: "intended" | "unexpected" | "cancelled"; detail: string };
const events: Ev[] = [];

async function open(browser: Browser, vp: (typeof VIEWPORTS)[number], screen: string, intended: RegExp[] = []) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.mobile ? 2 : 1, isMobile: vp.mobile, hasTouch: vp.mobile, locale: "ko-KR" });
  const page = await ctx.newPage();
  const ok = (u: string) => intended.some((re) => re.test(u));
  const push = (kind: Ev["kind"], detail: string) => events.push({ viewport: vp.name, screen, kind, detail });
  page.on("pageerror", (e) => push("unexpected", `pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const u = m.location().url ?? "";
    if (/^Failed to load resource/.test(m.text()) && u) return; // 아래 response/requestfailed에서 URL로 판정
    push("unexpected", `console.error: ${m.text()}`);
  });
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText ?? "";
    const line = `${why} ${r.method()} ${new URL(r.url()).pathname}`;
    push(why === "net::ERR_ABORTED" ? "cancelled" : ok(r.url()) ? "intended" : "unexpected", line);
  });
  page.on("response", (r) => {
    if (r.status() < 400) return;
    push(ok(r.url()) ? "intended" : "unexpected", `HTTP ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  return { ctx, page };
}

async function shot(page: Page, name: string, vp: string, fullPage = true) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}/${name}-${vp}.png`, fullPage });
}
const vis = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });

test("Phase 2 검수 대응 화면 캡처", async ({ browser }) => {
  test.setTimeout(600_000);
  mkdirSync(OUT, { recursive: true });
  const anon = await client();
  const health = await anon.get<{ buildId: string; database: string }>("/api/health");

  // 준비: 남은 제재가 있는 곡(A 소명 수용, B 게시중단), 동의 기록 있는 커버, 120곡 탐색 경계
  const ad = await asDemo("demoadmin");
  const creator = await newUser("창작");
  const song = await publicSong(creator, { title: "남은 제재 확인 곡" });
  const rep = async (who: TestUser, reason: string) => who.api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: song.id, reason, detail: "" });
  const a = await rep(await newUser("신고"), "권리 침해");
  const b = await rep(await newUser("신고"), "스팸");
  await ad.post(`/api/admin/reports/${a.id}`, { action: "takedown", reason: "권리 침해 소지 확인" });
  await ad.post(`/api/admin/reports/${b.id}`, { action: "takedown", reason: "스팸 의심" });
  await creator.api.post(`/api/reports/${a.id}/appeal`, { text: "직접 만든 곡이에요. 생성 기록을 냈어요." });
  await ad.post(`/api/admin/reports/${a.id}`, { action: "restore", reason: "생성 기록 확인, 권리 침해 아님" });
  const coverSong = await publicSong(creator, { title: "동의 기록 확인 곡" });
  const singer = await newUser("가창");
  await singer.api.post("/api/covers", { songId: coverSong.id, url: `https://youtu.be/${"Capture0001"}`, agree: true });
  const tag = `경계${Date.now().toString(36)}`;
  await insertPublicSongs(creator.id, tag, 120);
  const queueUser = await newUser("예약");
  await queueUser.api.post("/api/me/queue", { songIds: ["s1005", "s1008"] }, "PUT");

  for (const vp of VIEWPORTS) {
    // 1) 홈(승인 디자인 유지 확인)
    {
      const { ctx, page } = await open(browser, vp, "home");
      await page.goto("/", { waitUntil: "networkidle" });
      await shot(page, "01-home", vp.name, false);
      await ctx.close();
    }
    // 2) 예약 저장 실패(PUT 500) 안내 — 의도한 실패
    {
      const { ctx, page } = await open(browser, vp, "queue-save-error", [/\/api\/me\/queue$/]);
      await loginAs(page, queueUser);
      await page.route("**/api/me/queue", (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"ok":false,"error":{"code":"INTERNAL","message":"x"}}' }) : r.continue()));
      const loaded = page.waitForResponse((r) => /\/api\/me\/queue$/.test(r.url()) && r.request().method() === "GET");
      await page.goto("/", { waitUntil: "networkidle" });
      await loaded;
      await vis(page, "song-row-1009").click();
      await page.getByRole("button", { name: /예약$/ }).filter({ visible: true }).first().click();
      await expect(vis(page, "queue-sync-dock")).toBeVisible();
      await shot(page, "02-queue-save-error", vp.name, false);
      await vis(page, "open-queue").dispatchEvent("click"); // 캡처 전용: LED 애니메이션 때문에 '안정' 판정이 끝나지 않음
      await expect(vis(page, "queue-sync-sheet")).toBeVisible();
      await shot(page, "03-queue-save-error-sheet", vp.name, false);
      await ctx.close();
    }
    // 3) 예약 저장 401(로그인 만료) 안내 — 의도한 실패
    {
      const { ctx, page } = await open(browser, vp, "queue-401", [/\/api\/me\/queue$/]);
      await loginAs(page, queueUser);
      await page.route("**/api/me/queue", (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 401, contentType: "application/json", body: '{"ok":false,"error":{"code":"UNAUTHORIZED","message":"x"}}' }) : r.continue()));
      const loaded = page.waitForResponse((r) => /\/api\/me\/queue$/.test(r.url()) && r.request().method() === "GET");
      await page.goto("/songs/s1011", { waitUntil: "networkidle" });
      await loaded;
      await page.getByRole("button", { name: "예약하기" }).filter({ visible: true }).click();
      await expect(vis(page, "queue-sync-dock")).toBeVisible();
      await shot(page, "04-queue-401", vp.name, false);
      await ctx.close();
    }
    // 4) 권한 없음: 일반 회원이 운영 화면
    {
      const { ctx, page } = await open(browser, vp, "admin-denied", [/\/api\/admin\//]);
      await loginAs(page, singer);
      await page.goto("/admin", { waitUntil: "networkidle" });
      await expect(page.getByText("운영자만 볼 수 있는 화면이에요.").filter({ visible: true })).toBeVisible();
      await shot(page, "05-admin-denied", vp.name);
      await ctx.close();
    }
    // 5) 남은 제재: 창작자 곡 관리, 비회원 접근
    {
      const { ctx, page } = await open(browser, vp, "my-song-sanctions");
      await loginAs(page, creator);
      await page.goto(`/my/songs/${song.id}`, { waitUntil: "networkidle" });
      await expect(vis(page, "my-song-sanctions")).toBeVisible();
      await shot(page, "06-my-song-remaining-sanction", vp.name);
      await ctx.close();
    }
    {
      const { ctx, page } = await open(browser, vp, "anon-hidden-song", [new RegExp(`/api/songs/${song.id}$`)]);
      await page.goto(`/songs/${song.id}`, { waitUntil: "networkidle" });
      await expect(page.getByText("없는 곡이거나 공개되지 않은 곡이에요.").filter({ visible: true })).toBeVisible();
      await shot(page, "07-anon-hidden-song", vp.name);
      await ctx.close();
    }
    // 6) 운영 화면: 처리 사유 입력 → 소명 수용 후 '아직 비공개' 안내, 곡 제재 원인, 커버 동의 기록
    {
      const s2 = await publicSong(creator, { title: `소명 수용 확인 ${vp.name}` });
      const r1 = await (await newUser("신고")).api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: s2.id, reason: "권리 침해", detail: "" });
      const r2 = await (await newUser("신고")).api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: s2.id, reason: "스팸", detail: "" });
      await ad.post(`/api/admin/reports/${r1.id}`, { action: "takedown", reason: "권리 침해 소지 확인" });
      await ad.post(`/api/admin/reports/${r2.id}`, { action: "takedown", reason: "스팸 의심" });
      await creator.api.post(`/api/reports/${r1.id}/appeal`, { text: "직접 만든 곡이에요." });
      const { ctx, page } = await open(browser, vp, "admin-reports");
      await loginAs(page, "demoadmin");
      await page.goto("/admin", { waitUntil: "networkidle" });
      const card = vis(page, `report-${r1.id}`);
      await card.getByTestId(`restore-report-${r1.id}`).click();
      await card.screenshot({ path: `${OUT}/08-admin-reason-required-${vp.name}.png` });
      await card.getByLabel("소명 수용 사유").fill("생성 기록 확인, 권리 침해 아님");
      await card.getByRole("button", { name: "소명 수용 확정" }).click();
      await expect(vis(page, "admin-msg")).toContainText("아직 비공개예요");
      await vis(page, "admin-msg").scrollIntoViewIfNeeded();
      await shot(page, "09-admin-restore-still-hidden", vp.name, false);
      const tabs = page.getByRole("group", { name: "운영 메뉴" }).filter({ visible: true });
      await tabs.getByRole("button", { name: "곡", exact: true }).click();
      await vis(page, `ad-song-sanctions-${s2.id}`).scrollIntoViewIfNeeded();
      await shot(page, "10-admin-song-sanctions", vp.name, false);
      await tabs.getByRole("button", { name: "커버", exact: true }).click();
      await expect(page.locator('[data-testid^="ad-cover-consent-"]').filter({ visible: true }).first()).toBeVisible();
      await shot(page, "11-admin-cover-consent", vp.name);
      await ctx.close();
    }
    // 7) 동의 없이 커버 등록 시도
    {
      const { ctx, page } = await open(browser, vp, "cover-no-consent");
      await loginAs(page, singer);
      await page.goto(`/songs/${coverSong.id}/sing`, { waitUntil: "networkidle" });
      await vis(page, "sns-url").fill("https://youtu.be/Capture0002");
      await vis(page, "submit-cover").click();
      await expect(page.getByText("확인 항목에 동의해야 등록할 수 있어요.").filter({ visible: true })).toBeVisible();
      await shot(page, "12-cover-no-consent", vp.name);
      await ctx.close();
    }
    // 8) 탐색: 조건 적용 뒤 페이지, 더 보기 / 정말 없는 조건의 빈 상태
    {
      const { ctx, page } = await open(browser, vp, "explore");
      await page.goto(`/explore?q=${encodeURIComponent(tag)}&status=waiting-first`, { waitUntil: "networkidle" });
      await expect(vis(page, "explore-more")).toBeVisible();
      await shot(page, "13-explore-more", vp.name, false);
      await page.goto(`/explore?q=${encodeURIComponent(tag)}&status=closed`, { waitUntil: "networkidle" });
      await shot(page, "14-explore-empty-closed", vp.name, false);
      await ctx.close();
    }
  }

  const unexpected = events.filter((e) => e.kind === "unexpected");
  writeFileSync(`${OUT}/events.json`, JSON.stringify({ buildId: health.buildId, database: health.database, intended: events.filter((e) => e.kind === "intended"), cancelled: events.filter((e) => e.kind === "cancelled"), unexpected }, null, 2));
  expect(unexpected, "예상 밖 콘솔·네트워크 실패").toEqual([]);
});
