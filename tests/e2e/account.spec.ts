import { addCover, loginAs, newUser, publicSong } from "../support/api";
import { resetLink } from "../support/mail";
import { expect, test } from "./fixtures";

test("비밀번호를 잊으면 메일 주소로 새로 정하고 로그인한다", async ({ page }) => {
  const u = await newUser("분실");
  const at = (id: string) => page.getByTestId(id).filter({ visible: true });
  await page.goto("/login");
  await at("to-reset").click();
  await at("reset-email").fill(u.email);
  await at("reset-request").click();
  await expect(at("reset-sent")).toBeVisible();

  await page.goto("about:blank");
  await page.goto(await resetLink(u.email));
  await at("reset-password").fill("Brand-new-secret-77");
  expect(page.url()).not.toContain("token"); // 주소창에 남지 않는다
  await at("reset-again").fill("different-secret-77");
  await at("reset-save").click();
  await expect(page.getByText("두 비밀번호가 서로 달라요.")).toBeVisible();
  await at("reset-again").fill("Brand-new-secret-77");
  await at("reset-save").click();
  await expect(at("reset-done")).toBeVisible();

  await page.getByRole("link", { name: "로그인", exact: true }).filter({ visible: true }).last().click();
  await at("auth-email").fill(u.email);
  await at("auth-password").fill("Brand-new-secret-77");
  await at("auth-submit").click();
  await expect(page.getByRole("heading", { level: 1, name: u.name })).toBeVisible();
});

test("이미 쓴 재설정 링크는 이유를 알리고 다시 요청하게 한다", async ({ page, expectFailure }) => {
  expectFailure(/password-reset\/confirm/);
  await page.goto(`/password-reset#token=${"a".repeat(43)}`);
  await page.getByTestId("reset-password").fill("Brand-new-secret-77");
  await page.getByTestId("reset-again").fill("Brand-new-secret-77");
  await page.getByTestId("reset-save").click();
  await expect(page.getByTestId("reset-error")).toContainText("이미 쓴 링크");
  await page.getByRole("button", { name: "재설정 메일 다시 요청하기" }).click();
  await expect(page.getByTestId("reset-email")).toBeVisible();
});

test("MY에서 탈퇴하면 로그아웃되고, 내 커버는 '탈퇴한 회원'으로 프로필 링크 없이 보인다", async ({ page, expectFailure }) => {
  expectFailure(/\/api\/me\/withdraw/);
  const at = (id: string) => page.getByTestId(id).filter({ visible: true });
  const u = await newUser("안녕");
  const song = await publicSong(await newUser("창작"));
  await addCover(u, song.id);
  await loginAs(page, u);
  await page.goto("/my");
  await at("to-withdraw").click();
  await at("withdraw-submit").click();
  await expect(at("withdraw-password")).toBeFocused();
  await at("withdraw-password").fill("wrong-password-1");
  await at("withdraw-confirm").check();
  await at("withdraw-submit").click();
  await expect(page.getByText("비밀번호가 맞지 않아요.")).toBeVisible();
  await at("withdraw-password").fill(u.password);
  await at("withdraw-submit").click();
  await expect(at("withdraw-done")).toBeVisible();

  await page.goto(`/songs/${song.id}`);
  const list = at("cover-list");
  await expect(list).toContainText("탈퇴한 회원");
  await expect(list).not.toContainText(u.name);
  await expect(list.locator('a[href^="/profile/"]')).toHaveCount(0);
  await page.goto("/my");
  await expect(at("login-required")).toBeVisible();
});

test("메일을 등록하기 전에는 재설정 화면이 준비 중이라고 알리고 입력을 받지 않는다", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    expect(body.data.mailReady).toBe(true); // 검사 서버에는 등록돼 있다
    await route.fulfill({ response: res, json: { ...body, data: { ...body.data, mailReady: false } } });
  });
  await page.goto("/password-reset");
  await expect(page.getByTestId("reset-unavailable")).toBeVisible();
  await expect(page.getByTestId("reset-email")).toHaveCount(0);
});

test("가입할 때 약관을 읽고 동의해야 하며, 초안이면 초안이라고 알린다", async ({ page }) => {
  const at = (id: string) => page.getByTestId(id).filter({ visible: true });
  const h = `s_${Date.now().toString(36)}`;
  await page.goto("/login");
  await at("to-register").click();
  const [doc] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "이용약관 내용 보기(새 창)" }).click()]);
  await expect(doc.getByRole("heading", { level: 1, name: "이용약관" })).toBeVisible();
  await expect(doc.getByTestId("legal-draft")).toBeVisible();
  await doc.close();
  await at("auth-email").fill(`${h}@example.test`);
  await at("auth-password").fill("Long-enough-9x");
  await at("auth-handle").fill(h);
  await at("auth-name").fill("가입자");
  await at("auth-agreeTerms").check();
  await at("auth-submit").click();
  await expect(at("auth-agreePrivacy")).toBeFocused();
  await expect(page.getByText("개인정보 수집·이용에 동의해야 가입할 수 있어요.")).toBeVisible();
  await at("auth-agreePrivacy").check();
  await at("auth-submit").click();
  await expect(page.getByRole("heading", { level: 1, name: "가입자" })).toBeVisible();
});
