// 화면 캡처: node scripts/capture-screens.mjs [baseURL] [outDir] [routes...]
// 기본: 홈 + 주요 화면을 360/390/430/768/1440 폭으로 캡처한다.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const base = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3] ?? "docs/design/screenshots";
const routes = process.argv.slice(4).length
  ? process.argv.slice(4)
  : ["/", "/explore", "/songs/s1005", "/songs/s1005/sing", "/upload", "/challenges", "/challenges/ch1", "/my", "/proof", "/login", "/notifications", "/admin"];

const viewports = [
  { name: "m360", width: 360, height: 800, mobile: true },
  { name: "m390", width: 390, height: 844, mobile: true },
  { name: "m430", width: 430, height: 932, mobile: true },
  { name: "t768", width: 768, height: 1024, mobile: true },
  { name: "pc1440", width: 1440, height: 900, mobile: false },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
for (const vp of viewports) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    locale: "ko-KR",
  });
  for (const r of routes) {
    const page = await ctx.newPage();
    page.on("console", (m) => m.type() === "error" && errors.push(`${vp.name} ${r}: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`${vp.name} ${r}: ${e.message}`));
    await page.goto(base + r, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const slug = r === "/" ? "home" : r.slice(1).replace(/\//g, "_");
    await page.screenshot({ path: `${out}/${slug}-${vp.name}.png`, fullPage: r !== "/" });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? `console errors:\n${errors.join("\n")}` : "no console errors");
