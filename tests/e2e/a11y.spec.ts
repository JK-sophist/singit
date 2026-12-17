import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { loginAs, newChallenge, newUser, publicSong, uploadSong } from "../support/api";
import { expect, test } from "./fixtures";

/** WCAG 2.2 A·AA 자동 검사(axe). 규칙을 끄거나 화면 일부를 빼지 않는다. 자동 검사는 접근성 문제의 일부만 찾는다. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/**
 * axe는 바탕이 그라데이션이거나 다른 요소와 겹치면 대비를 '판정 보류'로 남긴다.
 * 그 요소는 실제 바탕(가장 가까운 불투명 배경)의 모든 색 중 가장 불리한 색으로 직접 계산한다. 계산할 수 없으면 실패로 본다.
 */
async function worstContrast(page: Page, selectors: string[]) {
  return page.evaluate((sels) => {
    const parse = (c: string) => {
      const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(c);
      return m ? { rgb: [+m[1], +m[2], +m[3]], a: m[4] === undefined ? 1 : +m[4] } : null;
    };
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (x: number[], y: number[]) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
    const bad: string[] = [];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue; // 검사 사이에 사라진 요소
      const st = getComputedStyle(el);
      const fg = parse(st.color);
      let bgs: number[][] = [];
      for (let n: Element | null = el; n && !bgs.length; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.backgroundImage.includes("gradient")) {
          bgs = (cs.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(parse).filter((c) => c && c.a === 1).map((c) => c!.rgb);
        }
        const solid = parse(cs.backgroundColor);
        if (!bgs.length && solid && solid.a === 1) bgs = [solid.rgb];
      }
      if (!fg || fg.a < 1 || !bgs.length) {
        bad.push(`${sel} 대비를 계산하지 못함(${st.color})`);
        continue;
      }
      const size = parseFloat(st.fontSize);
      const need = size >= 24 || (size >= 18.66 && +st.fontWeight >= 700) ? 3 : 4.5;
      const got = Math.min(...bgs.map((b) => ratio(fg.rgb, b)));
      if (got < need) bad.push(`${sel} 대비 ${got.toFixed(2)}:1 < ${need}:1`);
    }
    return bad;
  }, selectors);
}

async function scan(page: Page, where: string) {
  // 글꼴·목록이 늦게 바뀌면 대비·이름 판정이 흔들린다
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const found = r.violations.flatMap((v) => v.nodes.map((n) => `${where} [${v.impact}] ${v.id} ${n.target.join(" ")} — ${(n.any[0] ?? n.all[0] ?? n.none[0])?.message ?? v.help}`));
  for (const v of r.incomplete) {
    if (v.id === "color-contrast") found.push(...(await worstContrast(page, v.nodes.map((n) => String(n.target[0])))).map((m) => `${where} ${m}`));
    else found.push(...v.nodes.map((n) => `${where} [판정 보류] ${v.id} ${n.target.join(" ")} ${n.html.slice(0, 160)} ${(n.any[0] ?? n.all[0] ?? n.none[0])?.message ?? ""}`));
  }
  expect.soft(found, `${where} 접근성 위반`).toEqual([]);
}

// 한 테스트가 10개 넘는 화면을 차례로 검사한다(부하가 걸린 WebKit에서 2분을 넘긴다)
test.setTimeout(240_000);

const visible = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });

test("검사기가 실제로 위반을 찾는다(빈 통과 방지)", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("auth-submit")).toBeVisible();
  await page.waitForLoadState("networkidle"); // 하이드레이션 전에 DOM을 바꾸면 React 오류가 난다
  await page.evaluate(() => document.querySelector("main")!.insertAdjacentHTML("beforeend", '<button></button><p style="color:#ccc;background:#fff">흐린 글자</p><p id="grad" style="color:#999;background:linear-gradient(#000,#fff)">그라데이션</p>'));
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(r.violations.map((v) => v.id)).toEqual(expect.arrayContaining(["button-name", "color-contrast"]));
  expect(await worstContrast(page, ["#grad"])).toEqual([expect.stringContaining("대비 2.8")]);
});

for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`접근성 ${vp.width}px`, () => {
    test.use({ viewport: vp });

    test("비로그인 화면", async ({ page, expectFailure }) => {
      expectFailure(/\/no-such-page$/);
      await page.goto("/");
      await expect(page.getByTestId("song-row-1008")).toBeVisible();
      await scan(page, "홈");
      for (const [path, ready] of [
        ["/explore", "explore-row-1005"],
        ["/songs/s1005", "report-open"],
        ["/songs/s1005/sing", "login-required"],
        ["/upload", "login-required"],
        ["/my", "login-required"],
        ["/login", "auth-submit"],
        ["/password-reset", "reset-request"],
        ["/my/withdraw", "login-required"],
      ] as const) {
        await page.goto(path);
        await expect(visible(page, ready).first()).toBeVisible();
        await scan(page, path);
      }
      await page.goto("/login");
      await visible(page, "to-register").click();
      await expect(visible(page, "auth-agreeTerms")).toBeVisible();
      await scan(page, "회원가입");
      for (const path of ["/legal/terms", "/legal/privacy", "/challenges", "/challenges/ch1", "/challenges/new", "/proof", "/notifications", "/admin", "/profile/dalmuri", "/no-such-page"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await scan(page, path);
      }
    });

    test("회원 화면과 열린 창", async ({ page }) => {
      const u = await newUser("접근");
      const song = await publicSong(u, { mr: true });
      const hidden = await uploadSong(u);
      const ch = await newChallenge(u, song.id);
      await loginAs(page, u);
      for (const path of ["/my", "/my/withdraw", `/my/songs/${song.id}`, `/my/songs/${hidden.id}`, "/upload", `/songs/${song.id}/sing`, "/songs/s1008/sing", "/challenges/new", `/challenges/${ch.id}`, "/proof", "/notifications"]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await scan(page, `회원 ${path}`);
      }
      await page.goto("/");
      await expect(page.getByTestId("song-row-1008")).toBeVisible();
      await visible(page, "open-queue").click();
      await expect(visible(page, "queue-sheet")).toBeVisible();
      await scan(page, "예약 목록 창");
      await page.goto("/");
      await visible(page, "open-number-pad").click();
      await expect(page.getByRole("dialog").filter({ visible: true })).toBeVisible();
      await scan(page, "번호 입력 창");
      await page.goto(`/password-reset#token=${"a".repeat(43)}`);
      await expect(visible(page, "reset-save")).toBeVisible();
      await scan(page, "새 비밀번호");
      await page.goto("/songs/s1005");
      await visible(page, "report-open").click();
      await scan(page, "신고 입력");
    });

    test("운영자 화면", async ({ page }) => {
      await loginAs(page, "demoadmin");
      await page.goto("/admin");
      await page.waitForLoadState("networkidle");
      await scan(page, "운영 개요");
      for (const name of ["곡", "커버", "챌린지", "회원", "기록"]) {
        const tab = page.getByRole("group", { name: "운영 메뉴" }).getByRole("button", { name, exact: true });
        await tab.click();
        await expect(tab).toHaveAttribute("aria-pressed", "true");
        await page.waitForLoadState("networkidle");
        await scan(page, `운영 탭 ${name}`);
      }
    });
  });
}
