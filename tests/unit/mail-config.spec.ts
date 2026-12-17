import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import { EMPTY_MAIL, mailConfigErrors, updateEnvText, type MailConfig } from "../../scripts/lib/mail-config";

const OK: MailConfig = { SMTP_HOST: "smtp.example.com", SMTP_PORT: "587", SMTP_USER: "api", SMTP_PASSWORD: 'a b#c"d$e\\f=', MAIL_FROM: "SINGIT <no-reply@example.com>", SINGIT_PUBLIC_URL: "https://example.com" };

test("메일 등록은 다른 설정을 건드리지 않고, 특수문자가 든 비밀번호를 그대로 저장하며, 다시 등록·해제할 수 있다", () => {
  const before = "# 설명\nSINGIT_DB_PASSWORD=keep-me\nSMTP_HOST=\nSMTP_HOST=old\n# SMTP_PORT=587\n";
  const after = updateEnvText(before, OK);
  expect(parseEnv(after)).toEqual({ SINGIT_DB_PASSWORD: "keep-me", ...OK });
  expect(after).toContain("# 설명\n");
  expect(updateEnvText(after, OK)).toBe(after);
  const off = updateEnvText(after, EMPTY_MAIL);
  expect(off).not.toContain(OK.SMTP_PASSWORD);
  expect(off).toMatch(/^SMTP_HOST=$/m); // pilot.sh가 등록 여부를 이 줄로 판단한다
});

test("잘못된 등록값을 거부하고, 오류에 비밀번호를 적지 않는다", () => {
  expect(mailConfigErrors(OK, { https: true })).toEqual([]);
  const bad: Partial<MailConfig>[] = [
    { SMTP_HOST: "https://smtp.example.com" }, { SMTP_HOST: "" }, { SMTP_PORT: "0" }, { SMTP_PASSWORD: "" }, { SMTP_USER: "" },
    { MAIL_FROM: "SINGIT" }, { MAIL_FROM: "SINGIT <a@b.com" }, { SINGIT_PUBLIC_URL: "http://example.com" }, { SINGIT_PUBLIC_URL: "https://example.com/" }, { SMTP_PASSWORD: "it's" }, { MAIL_FROM: "a@b.com\nX=1" },
  ];
  for (const b of bad) expect(mailConfigErrors({ ...OK, ...b }, { https: true }), Object.keys(b)[0]).not.toEqual([]);
  expect(mailConfigErrors({ ...OK, SMTP_PASSWORD: "sec'ret" }, { https: true }).join()).not.toContain("sec'ret");
  expect(mailConfigErrors(OK, { https: false }).join()).toContain("$");
});
