import type { Locator, Page } from "@playwright/test";
import { addCover, asDemo, client, futureDate, loginAs, newChallenge, newUser, publicSong, uniqueMp3, uploadSong, youtubeUrl, type TestUser } from "../support/api";
import { setChallengeDeadline } from "../support/db";
import { expect, test } from "./fixtures";

/**
 * docs/audit/CODEX_AUDIT.md A01~A14 회귀 테스트 (Phase 2: 실제 서버·DB 기준).
 * 각 테스트는 검수의 재현 경로를 실제 UI로 따라가고, 결과는 화면과 서버 API(새로고침 후 포함)로 확인한다.
 * 검사용 DB는 모든 테스트가 함께 쓰므로, 상태를 바꾸는 테스트는 직접 만든 계정·곡·챌린지를 쓴다.
 * Next.js는 이전 화면을 숨긴 채 보존하므로(Activity) 화면 요소는 visible 필터로 고른다.
 */
const FIXED_NOW = new Date("2026-12-14T12:00:00+09:00");
const v = (l: Locator) => l.filter({ visible: true });
const dotDate = (ymd: string) => ymd.replaceAll("-", ".");

interface SongBundle {
  songs: { id: string; audioUrl: string | null; mrUrl: string | null }[];
  covers: { id: string; url: string; challengeId: string | null; singerId: string }[];
}
interface ChallengeBundle {
  challenge: { id: string; status: string; deadline: string; description: string; title: string; rewardOffer: string | null };
  covers: { url: string; challengeId: string | null }[];
}

const songBundle = async (id: string, who?: TestUser) => (who ? who.api : await client()).get<SongBundle>(`/api/songs/${id}`);
const challengeBundle = async (id: string) => (await client()).get<ChallengeBundle>(`/api/challenges/${id}`);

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

/** 창작자 + 공개 곡 + 공개 챌린지 + 로그인한 가창자 */
async function challengeSetup(page: Page, opts: { publish?: boolean } = {}) {
  const owner = await newUser("개최");
  const song = await publicSong(owner);
  const ch = await newChallenge(owner, song.id, { publish: opts.publish ?? true });
  const singer = await newUser("가창");
  await loginAs(page, singer);
  return { owner, song, ch, singer };
}

test.describe("A01 챌린지 진입 맥락", () => {
  test("'이 챌린지에 참여하기'로 들어와 기본값 그대로 제출하면 그 챌린지 참여작이 된다", async ({ page }) => {
    const { song, ch } = await challengeSetup(page);
    await page.goto(`/challenges/${ch.id}`);
    await expect(v(page.getByTestId("join-challenge"))).toBeVisible();
    await expect(page.getByTestId("entries")).toHaveCount(0);
    await v(page.getByTestId("join-challenge")).click();
    await expect(page).toHaveURL(new RegExp(`/songs/${song.id}/sing\\?challenge=${ch.id}$`));
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue(ch.id);
    // 새로고침해도 같은 맥락
    await page.reload();
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue(ch.id);
    const url = youtubeUrl();
    await submitCover(page, url);
    await expect(v(page.getByTestId("joined-challenge"))).toContainText(ch.title);
    const b = await challengeBundle(ch.id);
    expect(b.covers.find((c) => c.url === url)?.challengeId).toBe(ch.id);
    await page.goto(`/challenges/${ch.id}`);
    await expect(v(page.getByTestId("entries")).getByRole("listitem")).toHaveCount(1);
  });

  test("'첫 참여작 올리기'도 챌린지를 전달한다", async ({ page }) => {
    const owner = await newUser("개최");
    const song = await publicSong(owner);
    const ch = await newChallenge(owner, song.id, { publish: false }); // 작성 중
    await loginAs(page, owner);
    await page.goto(`/challenges/${ch.id}`);
    await v(page.getByTestId("to-open")).click();
    await v(page.getByTestId("first-entry")).click();
    await expect(page).toHaveURL(new RegExp(`/songs/${song.id}/sing\\?challenge=${ch.id}$`));
    await submitCover(page, youtubeUrl());
    await expect(v(page.getByTestId("joined-challenge"))).toBeVisible();
    await page.goto(`/challenges/${ch.id}`);
    await expect(v(page.getByTestId("entries")).getByRole("listitem")).toHaveCount(1);
  });

  test("일반 진입은 고르지 않으면 챌린지 없이 저장된다", async ({ page }) => {
    const { song, singer } = await challengeSetup(page);
    await page.goto(`/songs/${song.id}/sing`);
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue("");
    const url = youtubeUrl();
    await submitCover(page, url);
    await expect(v(page.getByText("챌린지 없이 곡 커버로 등록했어요."))).toBeVisible();
    const b = await songBundle(song.id, singer);
    const mine = b.covers.find((c) => c.url === url);
    expect(mine).toBeDefined();
    expect(mine?.challengeId ?? null).toBeNull();
  });

  for (const kind of ["other-song", "cancelled", "closed", "missing"] as const) {
    const reason = { "other-song": "이 곡의 챌린지가 아니에요", cancelled: "취소된 챌린지예요", closed: "참여를 마감했어요", missing: "찾을 수 없는 챌린지예요" }[kind];
    test(`잘못된 챌린지(${kind})는 거부하고 조용히 일반 커버로 저장하지 않는다`, async ({ page }) => {
      const { owner, song, ch, singer } = await challengeSetup(page);
      let target = song.id;
      let chId = ch.id;
      if (kind === "other-song") target = (await publicSong(owner)).id;
      if (kind === "cancelled") await owner.api.post(`/api/challenges/${ch.id}/transition`, { to: "cancelled", reason: "검사" });
      if (kind === "closed") await owner.api.post(`/api/challenges/${ch.id}/transition`, { to: "closed" });
      if (kind === "missing") chId = "nope";
      await page.goto(`/songs/${target}/sing?challenge=${chId}`);
      await expect(v(page.getByTestId("challenge-blocked"))).toContainText(reason);
      const url = youtubeUrl();
      await submitCover(page, url);
      await expect(v(page.getByText(/챌린지에 참여할지 골라 주세요/))).toBeVisible();
      expect((await songBundle(target, singer)).covers.some((c) => c.url === url)).toBe(false);
      // 사용자가 명시적으로 '챌린지 없이 등록'을 고르면 일반 커버로 등록된다
      await v(page.getByTestId("challenge-select")).selectOption("");
      await v(page.getByTestId("submit-cover")).click();
      await expect(v(page.getByText("챌린지 없이 곡 커버로 등록했어요."))).toBeVisible();
      const mine = (await songBundle(target, singer)).covers.find((c) => c.url === url);
      expect(mine).toBeDefined();
      expect(mine?.challengeId ?? null).toBeNull();
    });
  }
});

test.describe("A03/A04 마감일 검증과 기한 지난 참여 차단", () => {
  test("초안 마감일을 비우거나 과거로 저장하면 필드 오류만 나고 예외가 없다", async ({ page }) => {
    const owner = await newUser("개최");
    const song = await publicSong(owner);
    const ch = await newChallenge(owner, song.id, { publish: false });
    await loginAs(page, owner);
    await page.goto(`/challenges/${ch.id}`);
    await v(page.getByTestId("ch-edit-open")).click();
    const dl = v(page.getByTestId("ed-dl"));
    await dl.fill("");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByText("마감일을 고르세요."))).toBeVisible();
    await expect(dl).toBeFocused();
    await dl.fill("2020-01-01");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByText("마감일은 오늘 이후여야 해요."))).toBeVisible();
    expect(Date.parse((await challengeBundle(ch.id).catch(() => null))?.challenge.deadline ?? ch.deadline)).toBe(Date.parse(ch.deadline));
    // 서버도 같은 규칙으로 거부한다
    await expect(owner.api.post(`/api/challenges/${ch.id}`, { deadlineDate: "2020-01-01" }, "PATCH")).rejects.toThrow(/400/);
  });

  test("모집 중 단축은 거부, 연장은 허용", async ({ page }) => {
    const owner = await newUser("개최");
    const song = await publicSong(owner);
    const ch = await newChallenge(owner, song.id, { days: 120 });
    await loginAs(page, owner);
    await page.goto(`/challenges/${ch.id}`);
    await v(page.getByTestId("ch-edit-open")).click();
    await v(page.getByTestId("ed-dl")).fill(futureDate(60));
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByText("참여 받는 중에는 마감일을 앞당길 수 없어요. 연장만 가능해요."))).toBeVisible();
    await v(page.getByTestId("ed-dl")).fill(futureDate(150));
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByTestId("ch-msg"))).toHaveText("수정했어요.");
    await expect(v(page.getByText(`${dotDate(futureDate(150))} 23:59 (한국시간) 마감`))).toBeVisible();
    // 서버에 저장됐고, 서버도 단축을 거부한다
    await page.reload();
    await expect(v(page.getByText(`${dotDate(futureDate(150))} 23:59 (한국시간) 마감`))).toBeVisible();
    await expect(owner.api.post(`/api/challenges/${ch.id}`, { deadlineDate: futureDate(60) }, "PATCH")).rejects.toThrow(/400|409/);
  });

  test("재검수 R02: 모집 중 챌린지에서 마감일은 그대로 두고 설명만 고치면 저장되고, 새로고침 뒤에도 설명 유지·마감 시각 불변", async ({ page }) => {
    const owner = await newUser("개최");
    const song = await publicSong(owner);
    const ch = await newChallenge(owner, song.id, { days: 120 });
    await loginAs(page, owner);
    await page.goto(`/challenges/${ch.id}`);
    await v(page.getByTestId("ch-edit-open")).click();
    await expect(v(page.getByTestId("ed-dl"))).toHaveValue(futureDate(120)); // 폼은 기존 마감일을 그대로 보낸다
    await v(page.getByTestId("ed-desc")).fill("설명만 바꿔요");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByTestId("ch-msg"))).toHaveText("수정했어요.");
    await expect(v(page.getByText("앞당길 수 없어요"))).toHaveCount(0);
    await page.reload();
    await expect(v(page.getByText("설명만 바꿔요"))).toBeVisible();
    const saved = (await challengeBundle(ch.id)).challenge;
    expect(saved.description).toBe("설명만 바꿔요");
    expect(Date.parse(saved.deadline)).toBe(Date.parse(ch.deadline));
  });

  test("마감일이 지난 초안은 공개할 수 없다(화면과 서버 모두)", async ({ page }) => {
    const owner = await newUser("개최");
    const song = await publicSong(owner);
    const ch = await newChallenge(owner, song.id, { publish: false });
    await setChallengeDeadline(ch.id, new Date(Date.now() - 60_000));
    await loginAs(page, owner);
    await page.goto(`/challenges/${ch.id}`);
    await v(page.getByTestId("to-open")).click();
    await expect(v(page.getByTestId("ch-msg"))).toContainText("마감일이 이미 지났어요");
    await expect(v(page.locator('[data-status="draft"]')).first()).toBeVisible();
    await expect(owner.api.post(`/api/challenges/${ch.id}/transition`, { to: "open" })).rejects.toThrow(/409|400/);
    expect((await challengeBundle(ch.id).catch(async () => (await owner.api.get<ChallengeBundle>(`/api/challenges/${ch.id}`)))).challenge.status).toBe("draft");
  });

  test("기한이 지난 open 챌린지는 상태가 open이어도 새 참여를 받지 않는다(화면 시계)", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-02-01T00:00:01+09:00")); // ch1 마감 직후
    await page.goto("/challenges/ch1");
    await expect(v(page.getByTestId("past-deadline"))).toBeVisible();
    await expect(page.getByTestId("join-challenge")).toHaveCount(0);
    await expect(v(page.getByTestId("join-closed"))).toBeVisible();
    await loginAs(page, await newUser("가창"));
    await page.goto("/songs/s1005/sing?challenge=ch1");
    await expect(v(page.getByTestId("challenge-blocked"))).toContainText("마감 시각");
  });

  test("서버는 마감 시각이 지난 챌린지를 스스로 마감하고 참여를 거부한다", async ({ page }) => {
    const { owner, song, ch, singer } = await challengeSetup(page);
    await setChallengeDeadline(ch.id, new Date(Date.now() - 60_000));
    // 상태 문자열은 open이지만 서버가 읽을 때 마감 처리한다
    expect((await challengeBundle(ch.id)).challenge.status).toBe("closed");
    await expect(singer.api.post("/api/covers", { songId: song.id, url: youtubeUrl(), challengeId: ch.id, agree: true })).rejects.toThrow(/409/);
    const admin = await asDemo("demoadmin");
    const logs = await admin.get<{ logs: { action: string; actor: string }[] }>(`/api/admin/logs?targetId=${ch.id}`);
    expect(logs.logs.some((l) => l.action === "challenge.auto-close" || /시스템/.test(l.actor))).toBe(true);
    await page.goto(`/challenges/${ch.id}`);
    await expect(v(page.locator('[data-status="closed"]')).first()).toBeVisible();
    await expect(page.getByTestId("join-challenge")).toHaveCount(0);
    void owner;
  });

  test("페이지를 연 뒤 마감되면 제출 직전 재검사로 막는다(화면 시계)", async ({ page }) => {
    const singer = await newUser("가창");
    await loginAs(page, singer);
    await page.clock.setFixedTime(new Date("2027-01-31T23:58:00+09:00"));
    await page.goto("/songs/s1005/sing?challenge=ch1");
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue("ch1");
    await page.clock.setFixedTime(new Date("2027-02-01T00:00:30+09:00"));
    const url = youtubeUrl();
    await submitCover(page, url);
    await expect(v(page.getByText(/마감 시각.*지나 참여를 받지 않아요/))).toBeVisible();
    expect((await songBundle("s1005")).covers.some((c) => c.url === url)).toBe(false);
  });

  test("페이지를 연 뒤 서버에서 마감되면 서버가 거부하고 화면이 이유를 보여 준다", async ({ page, expectFailure }) => {
    expectFailure(/\/api\/covers$/); // 마감 후 제출은 의도한 409
    const { song, ch, singer } = await challengeSetup(page);
    await page.goto(`/songs/${song.id}/sing?challenge=${ch.id}`);
    await expect(v(page.getByTestId("challenge-select"))).toHaveValue(ch.id);
    await setChallengeDeadline(ch.id, new Date(Date.now() - 60_000));
    const url = youtubeUrl();
    await submitCover(page, url);
    await expect(v(page.getByText(/마감/)).first()).toBeVisible();
    await expect(v(page.getByRole("heading", { name: "커버를 등록했어요" }))).toHaveCount(0);
    expect((await songBundle(song.id, singer)).covers.some((c) => c.url === url)).toBe(false);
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
  test("신고→게시중단 후 검색·상세·참여·프로필·홈에서 빠지고 새로고침 뒤에도 같다", async ({ page, expectFailure }) => {
    expectFailure(/\/api\/songs\/[A-Za-z0-9_-]+$/); // 게시중단 곡 조회는 의도한 404
    const creator = await newUser("창작");
    const title = `네온 검사 ${Date.now().toString(36)}`;
    const song = await publicSong(creator, { title });
    await loginAs(page, await newUser("신고"));
    await reportSong(page, song.id, "스팸");
    await loginAs(page, "demoadmin");
    await page.goto("/admin");
    const card = v(page.locator('[data-testid^="report-"]')).filter({ hasText: title });
    await card.getByRole("button", { name: "게시중단", exact: true }).click();
    await card.getByLabel("게시중단 사유").fill("스팸 신고 내용 확인");
    await card.getByRole("button", { name: "게시중단 확정" }).click();
    await expect(v(page.getByTestId("admin-msg"))).toHaveText("게시중단 처리했어요. 게시물은 비공개예요.");

    await page.context().clearCookies(); // 일반 방문자로
    await page.goto(`/explore?q=${encodeURIComponent(title)}`);
    await expect(v(page.getByText("조건에 맞는 곡이 없어요."))).toBeVisible();
    await page.goto(`/songs/${song.id}`);
    await expect(v(page.getByText("없는 곡이거나 공개되지 않은 곡이에요."))).toBeVisible();
    await page.reload();
    await expect(v(page.getByText("없는 곡이거나 공개되지 않은 곡이에요."))).toBeVisible();
    await page.goto(`/songs/${song.id}/sing`);
    await expect(page.getByTestId("submit-cover")).toHaveCount(0);
    await page.goto(`/profile/${creator.handle}`);
    await expect(v(page.getByText("공개된 곡이 없어요."))).toBeVisible();
    await page.goto("/");
    await v(page.getByRole("button", { name: "전체", exact: true })).click();
    await expect(page.getByTestId("song-row-1005")).toBeVisible();
    await expect(page.getByTestId(`song-row-${song.number}`)).toHaveCount(0);
    // 서버: 공개 API는 없음, 음원도 주지 않는다. 권리 상태는 그대로(확인 완료), 게시 상태만 중단
    const anon = await client();
    await expect(anon.get(`/api/songs/${song.id}`)).rejects.toThrow(/404/);
    const own = await creator.api.get<{ songs: { rightsStatus: string; moderationStatus: string }[] }>(`/api/me/songs/${song.id}`);
    expect(own.songs[0]).toMatchObject({ rightsStatus: "confirmed", moderationStatus: "taken-down" });
  });

  test("재생·선택·예약 중인 곡이 게시중단되면 재생을 멈추고 선택을 옮기며 예약에 안내한다", async ({ page, expectFailure }) => {
    expectFailure(/\/api\/media\/[A-Za-z0-9_-]+$/); // 게시중단 뒤 음원 요청은 의도한 404
    const creator = await newUser("창작");
    const title = `재생 검사 ${Date.now().toString(36)}`;
    const song = await publicSong(creator, { title });
    const listener = await newUser("청취");
    await loginAs(page, listener);
    await page.goto("/");
    await v(page.getByRole("button", { name: "전체", exact: true })).click();
    await v(page.getByTestId(`song-row-${song.number}`)).click();
    await page.getByRole("region", { name: "미니 플레이어" }).getByRole("button", { name: /예약$/ }).click();
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });

    // 다른 곳에서 운영자가 게시중단
    const reporter = await newUser("신고");
    const report = await reporter.api.post<{ id: string }>("/api/reports", { targetType: "song", targetId: song.id, reason: "권리 침해", detail: "" });
    await (await asDemo("demoadmin")).post(`/api/admin/reports/${report.id}`, { action: "takedown", reason: "검사: 게시중단 결정" });
    // 화면으로 돌아오면(또는 1분 안에) 목록을 다시 받아 반영한다
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByTestId("player-status")).toHaveText("지금은 들을 수 없는 곡이에요");
    expect((await audios(page))[0].paused).toBe(true);
    await expect(page.getByTestId("mini-play")).toHaveText(/다시 시도/);
    await page.getByTestId("mini-play").click(); // 다시 눌러도 재생되지 않는다
    await expect(page.getByTestId("player-status")).toHaveText("지금은 들을 수 없는 곡이에요");
    expect((await audios(page))[0].paused).toBe(true);
    // 선택은 공개 곡으로 옮겨진다(기본 선택곡)
    await expect(page.getByTestId("selected-title")).not.toHaveText(title);
    await page.getByTestId("open-queue").click();
    await expect(v(page.getByTestId("queue-sheet")).getByText("게시중단되었거나 비공개가 되어 들을 수 없어요")).toBeVisible();
  });
});

test.describe("A05 제출 영상 확인", () => {
  test.beforeEach(async ({ context }) => {
    // 외부로 실제 접속하지 않도록 새 창 요청을 가짜 응답으로 막는다(연결 주소만 검증)
    await context.route(/^https:\/\/(youtu\.be|www\.youtube\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>" }));
  });

  test("내가 등록한 커버는 키보드로 열 수 있고, fixture는 더미로 표시된다", async ({ page, context }) => {
    const creator = await newUser("창작");
    const song = await publicSong(creator);
    const singer = await newUser("가창");
    await loginAs(page, singer);
    await page.goto(`/songs/${song.id}/sing`);
    await submitCover(page, "https://www.youtube.com/watch?v=AuditVideo1&si=x");
    await v(page.getByTestId("go-song")).click();
    const link = v(page.getByTestId("cover-video-link"));
    await expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=AuditVideo1");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAccessibleName(new RegExp(`${singer.name}님의 커버 영상 열기, YouTube 새 창`));
    await link.focus();
    const [popup] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Enter")]);
    expect(popup.url()).toBe("https://www.youtube.com/watch?v=AuditVideo1");
    await popup.close();

    await page.goto("/songs/s1005");
    await expect(v(page.getByTestId("cover-dummy")).first()).toHaveText("시연 더미");
    await expect(page.getByTestId("cover-video-link")).toHaveCount(0);
  });

  test("챌린지 참여작 목록에서도 제출 영상을 연다", async ({ page }) => {
    const { owner, song, ch } = await challengeSetup(page);
    const url = youtubeUrl();
    await page.goto(`/songs/${song.id}/sing?challenge=${ch.id}`);
    await submitCover(page, url);
    await expect(v(page.getByTestId("joined-challenge"))).toBeVisible();
    await loginAs(page, owner);
    await page.goto(`/challenges/${ch.id}`);
    await expect(v(page.getByTestId("entries")).getByTestId("cover-video-link")).toHaveAttribute("href", url);
  });
});

test.describe("A06/A07 전역 플레이어: 이어듣기, 원곡/MR 일원화", () => {
  test("1005 재생 → 1007 선택 → 일시정지 → 이어듣기는 1005를 이어서, 1007은 명시적으로만", async ({ page }) => {
    const s1005 = (await songBundle("s1005")).songs[0];
    const s1007 = (await songBundle("s1007")).songs[0];
    await page.goto("/");
    await expect(page.getByTestId("selected-title")).toHaveText("엄마의 라디오");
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
    expect(paused.src.endsWith(s1005.audioUrl!)).toBe(true);

    await page.getByTestId("mini-play").click(); // 이어듣기
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/);
    const [resumed] = await audios(page);
    expect(resumed.src.endsWith(s1005.audioUrl!)).toBe(true);
    expect(resumed.time).toBeGreaterThanOrEqual(paused.time);

    await page.getByTestId("play-selected").click();
    await expect(page.getByTestId("mini-track")).toContainText("첫눈 예보");
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
    const all = await audios(page);
    expect(all).toHaveLength(1);
    expect(all[0].src.endsWith(s1007.audioUrl!)).toBe(true);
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
    expect(all[0].time).toBeLessThan(3); // 원곡은 처음부터(MR 위치를 이어받지 않음)
  });
});

test.describe("A08/A13 비공개곡 관리와 권리 처리 기록", () => {
  test("운영자 보완 요청(사유 필수) → MY에서 상태·사유 확인 → 보완 제출, 새로고침 후에도 유지", async ({ page }) => {
    const creator = await newUser("창작");
    const title = `거꾸로 검사 그네 ${Date.now().toString(36)}`;
    const song = await uploadSong(creator, { title, ai: true }); // 권리 확인 대기
    await loginAs(page, "demoadmin");
    await page.goto("/admin");
    await v(page.getByTestId(`reject-${song.id}`)).click();
    await expect(v(page.getByText("보완 요청 사유를 적어 주세요. 창작자에게 그대로 보여요."))).toBeVisible();
    await v(page.getByTestId(`reason-${song.id}`)).fill("생성 당시 유료 플랜 영수증 사본이 필요해요");
    await v(page.getByTestId(`reject-${song.id}`)).click();
    await expect(v(page.getByTestId("admin-msg"))).toHaveText("보완을 요청했어요.");
    await expect(page.getByTestId(`reject-${song.id}`)).toHaveCount(0);
    // 처리 기록은 서버 감사 로그에 남는다
    const admin = await asDemo("demoadmin");
    const logs = await admin.get<{ logs: { action: string; from: string | null; to: string | null; reason: string; actor: string }[] }>(`/api/admin/logs?targetId=${song.id}`);
    expect(logs.logs[0]).toMatchObject({ from: "pending", to: "rejected", reason: "생성 당시 유료 플랜 영수증 사본이 필요해요" });

    await loginAs(page, creator);
    await page.goto("/my");
    await expect(v(page.getByText("보완 요청을 받아 비공개예요"))).toBeVisible();
    await v(page.getByTestId(`my-song-${song.number}`)).click();
    await expect(page).toHaveURL(new RegExp(`/my/songs/${song.id}$`));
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
    await page.goto(`/explore?q=${encodeURIComponent(title)}`);
    await expect(v(page.getByText("조건에 맞는 곡이 없어요."))).toBeVisible();
    // 남의 비공개 곡은 소유자 화면에서도 '없음'
    const other = await newUser("타인");
    await expect(other.api.get(`/api/me/songs/${song.id}`)).rejects.toThrow(/404/);
  });

  test("곡 등록 → 내 곡 상태 보기(비로그인 시 로그인 안내) → 운영자 확인 후 공개, 기록 유지", async ({ page }) => {
    const creator = await newUser("창작");
    await page.goto(`/my/songs/s1012`);
    await expect(v(page.getByTestId("login-required"))).toBeVisible();
    await loginAs(page, creator);
    await page.goto("/upload");
    await v(page.getByTestId("audio-file")).setInputFiles({ name: "long.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1003) });
    await expect(v(page.getByTestId("audio-result"))).toContainText("검사 통과");
    await v(page.getByTestId("upload-mr-file")).setInputFiles({ name: "mr.mp3", mimeType: "audio/mpeg", buffer: uniqueMp3(1004) });
    await expect(v(page.getByTestId("upload-mr-result"))).toContainText("검사 통과");
    const longTitle = `아주 긴 제목을 가진 검사용 노래 한 곡이 목록에서 어떻게 보이는지 ${Date.now().toString(36)}`.slice(0, 60);
    await v(page.getByTestId("title")).fill(longTitle);
    await v(page.getByTestId("genre")).selectOption("인디");
    await v(page.getByTestId("lyrics")).fill("첫 줄\n둘째 줄");
    await v(page.getByTestId("ai-tool")).fill("AI 음악 생성 도구 C");
    await v(page.getByTestId("ai-plan")).fill("유료 플랜");
    await v(page.getByTestId("rights-agree")).check();
    await v(page.getByTestId("submit-song")).click();
    await expect(v(page.getByText("(서버 UTC 기록)"))).toBeVisible();
    await v(page.getByTestId("go-my-song")).click();
    await expect(v(page.getByTestId("my-song-state"))).toHaveText("권리 확인 대기 중이라 비공개예요");
    const id = page.url().split("/").pop()!;

    await loginAs(page, "demoadmin");
    await page.goto("/admin");
    await v(page.getByTestId(`confirm-${id}`)).click();
    await expect(v(page.getByTestId("admin-msg"))).toHaveText("확인하고 공개했어요.");
    await loginAs(page, creator);
    await page.goto(`/my/songs/${id}`);
    await expect(v(page.getByTestId("my-song-state"))).toHaveText("공개 중");
    await expect(v(page.getByTestId("my-song-log"))).toContainText("권리 확인 대기 → 확인 완료");
    await page.goto(`/explore?q=${encodeURIComponent(longTitle)}`);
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
    const owner = await newUser("개최");
    const song = await publicSong(owner);
    const draft = await newChallenge(owner, song.id, { publish: false });
    const open = await newChallenge(owner, song.id, { publish: true });
    await loginAs(page, owner);
    await page.goto(`/challenges/${draft.id}`);
    await v(page.getByTestId("ch-edit-open")).click();
    await v(page.getByTestId("ed-title")).fill("첫눈 예보 겨울 커버 (수정)");
    await v(page.getByTestId("ed-reward")).fill("선정작 크레딧 표기");
    await v(page.getByRole("button", { name: "저장" })).click();
    await expect(v(page.getByTestId("ch-msg"))).toHaveText("수정했어요.");
    await page.reload();
    await expect(v(page.getByRole("heading", { name: "첫눈 예보 겨울 커버 (수정)" }))).toBeVisible();
    await expect(v(page.getByText("선정작 크레딧 표기"))).toBeVisible();

    await page.goto(`/challenges/${open.id}`);
    await v(page.getByTestId("ch-edit-open")).click();
    await expect(v(page.getByTestId("ed-desc"))).toBeVisible();
    await expect(page.getByTestId("ed-title")).toHaveCount(0);
    await expect(page.getByTestId("ed-reward")).toHaveCount(0);
    // 서버도 모집 중 제목 변경을 거부한다
    await expect(owner.api.post(`/api/challenges/${open.id}`, { title: "몰래 바꾸기" }, "PATCH")).rejects.toThrow(/400|409/);
  });
});

test.describe("A10 시연 설명의 사실성", () => {
  test("시연 표시·테스트 톤·시각 출처·알림을 실제 동작대로 안내한다", async ({ page }) => {
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto("/songs/s1008");
    await expect(page.locator("header .tag-demo")).toHaveAttribute("title", /시연 데이터가 함께 보이고/);
    await expect(v(page.getByText(/테스트 톤\(사인파\)이 재생돼요/))).toBeVisible();
    await expect(v(page.getByText(/시연 데이터 고정값/))).toBeVisible();
    // 실제로 등록한 곡은 서버 시각 기록이고 테스트 톤 안내가 없다
    const creator = await newUser("창작");
    const song = await publicSong(creator);
    await page.goto(`/songs/${song.id}`);
    await expect(v(page.getByText(/서버 UTC 기록/))).toBeVisible();
    await expect(v(page.getByText(/테스트 톤/))).toHaveCount(0);
    // 커버를 등록하면 창작자에게 실제 알림이 간다
    await loginAs(page, await newUser("가창"));
    await page.goto(`/songs/${song.id}/sing`);
    await submitCover(page, youtubeUrl());
    await expect(v(page.getByText(/창작자에게 알림이 가요/))).toBeVisible();
    await loginAs(page, creator);
    await page.goto("/notifications");
    await expect(v(page.getByText(new RegExp(song.title))).first()).toBeVisible();
  });
});

test.describe("A11 SNS 채널 주소 거부", () => {
  test("검수 재현값 @AuditChannel은 화면과 서버 모두 거부한다", async ({ page }) => {
    const singer = await newUser("가창");
    await loginAs(page, singer);
    await page.goto("/songs/s1008/sing");
    await submitCover(page, "https://www.youtube.com/@AuditChannel");
    await expect(v(page.getByText(/영상 하나의 주소를 넣어 주세요/))).toBeVisible();
    await expect(singer.api.post("/api/covers", { songId: "s1008", url: "https://www.youtube.com/@AuditChannel", agree: true })).rejects.toThrow(/400/);
    expect((await songBundle("s1008")).covers.some((c) => c.url.includes("AuditChannel"))).toBe(false);
  });
});

test.describe("A14 플레이어 오류 안내", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("모바일에서 실패 원인을 잘림 없이 읽고, 복구 후 다시 시도가 성공한다", async ({ page, expectFailure }) => {
    expectFailure(/\/api\/media\/[A-Za-z0-9_-]+$/);
    await page.goto("/");
    await expect(page.getByTestId("selected-title")).toHaveText("엄마의 라디오");
    const dockTop = await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top);
    await page.route("**/api/media/*", (r) => r.abort());
    await page.getByTestId("mini-play").click();
    const st = page.getByTestId("player-status");
    await expect(st).toHaveText("음원을 불러오지 못했어요", { timeout: 10_000 });
    const clipped = await st.evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    expect(clipped, "오류 문구가 잘리지 않음").toBe(false);
    await expect(page.getByTestId("player-live")).toHaveText(/네트워크 연결을 확인하고 '다시 시도'를 눌러 주세요/);
    await expect(page.getByTestId("mini-play")).toHaveText(/다시 시도/);
    expect(await page.locator(".dock").evaluate((el) => el.getBoundingClientRect().top)).toBe(dockTop); // 도크 높이 변화 없음
    await page.unroute("**/api/media/*");
    await page.getByTestId("mini-play").click();
    await expect(page.getByTestId("mini-play")).toHaveText(/일시정지/, { timeout: 10_000 });
  });
});

void addCover;
