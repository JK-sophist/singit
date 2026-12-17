import { test as base, expect } from "@playwright/test";

/**
 * 모든 E2E 테스트에서 브라우저 이벤트를 원인별로 모아 판정한다.
 * - pageerror, console.error: 실패
 * - requestfailed: 엔진별 취소 문구(net::ERR_ABORTED 등, 페이지 이동·prefetch·음원 교체로 인한 취소)는 '취소'로 따로 기록하고, 그 밖의 실패는 실패
 * - HTTP 4xx/5xx 응답: 실패
 * 테스트가 의도적으로 만든 실패(음원 차단, 없는 주소 방문)는 그 테스트가 `expectFailure(URL 패턴)`으로 명시해야 제외된다.
 * 패턴은 URL에만 대조한다. 오류 문구 전체를 정규식으로 무시하지 않는다.
 */
type Fixtures = {
  expectFailure: (urlPattern: RegExp) => void;
  browserEvents: void;
};

/** 엔진별 '요청 취소' 문구(Chromium, Firefox, WebKit). 정확히 같은 문구만 취소로 본다 */
const CANCELLED = new Set(["net::ERR_ABORTED", "NS_BINDING_ABORTED", "Load request cancelled", "cancelled"]);

export const test = base.extend<Fixtures & { _allow: RegExp[] }>({
  _allow: async ({}, provide) => {
    await provide([]);
  },
  expectFailure: async ({ _allow }, provide) => {
    await provide((re) => {
      _allow.push(re);
    });
  },
  browserEvents: [
    async ({ page, _allow }, provide, testInfo) => {
      const failures: string[] = [];
      const cancelled: string[] = [];
      const allowed: string[] = [];
      const isAllowed = (url: string) => _allow.some((re) => re.test(url));

      page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        const url = m.location().url ?? "";
        // 리소스 실패 콘솔 메시지는 아래 requestfailed/response에서 URL 기준으로 판정한다
        if (/^Failed to load resource/.test(m.text()) && url) {
          if (isAllowed(url)) allowed.push(`console: ${url}`);
          return;
        }
        // WebKit(사파리)은 지원하지 않는 viewport 선택 항목을 오류로 남기고 무시한다(Chrome·Firefox용 가상 키보드 설정)
        if (m.text() === 'Viewport argument key "interactive-widget" not recognized and ignored.') return;
        // Firefox는 페이지 이동으로 취소된 글꼴 요청을 콘솔 오류로도 남긴다(2152398850 = NS_BINDING_ABORTED)
        if (/downloadable font: download failed .*status=2152398850 /.test(m.text())) {
          cancelled.push(m.text());
          return;
        }
        failures.push(`console.error: ${m.text()}${url ? ` (${url})` : ""}`);
      });
      page.on("requestfailed", (r) => {
        const why = r.failure()?.errorText ?? "";
        const line = `${why} ${r.method()} ${r.url()}`;
        if (CANCELLED.has(why)) cancelled.push(line);
        else if (isAllowed(r.url())) allowed.push(`requestfailed: ${line}`);
        else failures.push(`requestfailed: ${line}`);
      });
      page.on("response", (r) => {
        if (r.status() < 400) return;
        const line = `HTTP ${r.status()} ${r.request().method()} ${r.url()}`;
        if (isAllowed(r.url())) allowed.push(line);
        else failures.push(line);
      });

      await provide();

      if (cancelled.length) testInfo.annotations.push({ type: "취소된 요청(이동·교체)", description: cancelled.join("\n") });
      if (allowed.length) testInfo.annotations.push({ type: "의도한 실패", description: allowed.join("\n") });
      expect(failures, "브라우저 오류·실패 요청이 없어야 함").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
