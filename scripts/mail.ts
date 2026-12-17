/**
 * 메일 발송(SMTP) 등록. 실행: bash scripts/mail.sh …(개발) / bash scripts/pilot.sh mail …(실증)
 *   register  값을 물어보고 환경변수 파일에 저장. --host --port --user --from --url 로 미리 줄 수 있다. 비밀번호는 물어보거나 표준입력으로만
 *   status    등록 여부(비밀번호는 표시하지 않음)
 *   off       등록 해제
 *   test --to 주소   지금 설정으로 시험 메일 한 통
 */
import { chmodSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { ask, readSecret } from "./lib/prompt";
import { EMPTY_MAIL, MAIL_KEYS, mailConfigErrors, updateEnvText, type MailConfig } from "./lib/mail-config";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const cmd = process.argv[2];
  if (cmd === "test") {
    const to = arg("to") ?? "";
    if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(to)) throw new Error("--to 받을 주소가 필요합니다.");
    const { mailEnabled, sendMail } = await import("../src/server/mail");
    if (!mailEnabled()) throw new Error("메일이 등록되지 않았습니다. 먼저 register를 실행하세요.");
    if (!(await sendMail("test", to, "메일 등록 확인", "SINGIT 메일 발송이 연결됐어요. 이 메일은 등록 확인용이에요.\n"))) {
      throw new Error("보내지 못했습니다. 위 오류 코드를 확인하세요(EAUTH: 사용자·비밀번호, ESOCKET·ETIMEDOUT·EDNS: 서버 주소·포트·방화벽, ETLS: 암호화 미지원).");
    }
    console.log("[mail] 발송 서버가 시험 메일을 받았습니다. 받은편지함과 스팸함을 확인하세요.");
    return;
  }

  if (cmd === "alert") {
    const { sendMail } = await import("../src/server/mail");
    if (!(await sendMail("alert", arg("to") ?? "", "서버 점검 알림", `${arg("text") ?? ""}\n\n${new Date().toISOString()}\n`))) process.exitCode = 1;
    return;
  }

  const file = arg("file");
  if (!file) throw new Error("--file이 필요합니다.");
  const https = file !== ".env"; // 실증 구성은 https 주소만
  const text = readFileSync(file, "utf8");
  const parsed = parseEnv(text);
  const cur = Object.fromEntries(MAIL_KEYS.map((k) => [k, parsed[k] || EMPTY_MAIL[k]])) as MailConfig;
  const save = (c: MailConfig) => {
    const tmp = `${file}.tmp-${process.pid}`;
    writeFileSync(tmp, updateEnvText(text, c), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, file);
  };

  if (cmd === "status") {
    if (!cur.SMTP_HOST) return console.log("[mail] 등록 안 됨: 비밀번호 재설정 메일을 보내지 않습니다.");
    console.log(`[mail] 등록됨: ${cur.SMTP_HOST}:${cur.SMTP_PORT}, 로그인 ${cur.SMTP_USER ? "있음" : "없음"}, 보내는 사람 ${cur.MAIL_FROM}, 주소 ${cur.SINGIT_PUBLIC_URL}`);
    const errors = mailConfigErrors(cur, { https });
    if (errors.length) throw new Error(errors.join("\n"));
  } else if (cmd === "off") {
    save({ ...EMPTY_MAIL, SINGIT_PUBLIC_URL: cur.SINGIT_PUBLIC_URL });
    console.log(`[mail] 등록을 해제했습니다(${file}, 비밀번호 삭제). 서버를 다시 시작하면 적용됩니다.`);
  } else if (cmd === "register") {
    const tty = process.stdin.isTTY;
    const get = async (flag: string, label: string, k: keyof MailConfig) => arg(flag) ?? (tty ? await ask(label, cur[k]) : cur[k]);
    const c: MailConfig = {
      SMTP_HOST: await get("host", "SMTP 서버 주소", "SMTP_HOST"),
      SMTP_PORT: await get("port", "포트(587 또는 465)", "SMTP_PORT"),
      SMTP_USER: await get("user", "SMTP 사용자", "SMTP_USER"),
      MAIL_FROM: await get("from", "보내는 사람(예: SINGIT <no-reply@example.com>)", "MAIL_FROM"),
      SINGIT_PUBLIC_URL: await get("url", "서비스 주소(메일 링크에 쓰임)", "SINGIT_PUBLIC_URL"),
      SMTP_PASSWORD: "",
    };
    if (c.SMTP_USER) c.SMTP_PASSWORD = await readSecret("SMTP 비밀번호");
    const errors = mailConfigErrors(c, { https });
    if (errors.length) throw new Error(`저장하지 않았습니다.\n- ${errors.join("\n- ")}`);
    save(c);
    console.log(`[mail] 등록했습니다(${file}, 권한 600). 서버를 다시 시작한 뒤 test --to 로 확인하세요.`);
  } else throw new Error("사용: register | status | off | test --to 주소");
}

main().catch((e) => {
  console.error(`[mail] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
