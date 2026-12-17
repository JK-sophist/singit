/**
 * 메일 발송(SMTP). 특정 업체에 묶이지 않는다: 어느 발송 서비스든 SMTP 접속 정보만 환경변수로 넣는다.
 * SMTP_HOST가 없으면 꺼져 있고, 화면에는 '보낼 수 없음'으로 알린다(보낸 척하지 않는다).
 * 받는 주소·본문·링크는 로그에 남기지 않는다.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";
import { log } from "./log";

export const mailEnabled = () => !!env().SMTP_HOST;

const LOCAL = new Set(["localhost", "127.0.0.1", "::1"]);
let transport: Transporter | null = null;

function smtp(): Transporter {
  const e = env();
  return (transport ??= nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: e.SMTP_PORT,
    secure: e.SMTP_PORT === 465,
    // 바깥 서버로는 암호화 없이 보내지 않는다(이 컴퓨터 안의 검사용 서버만 예외)
    requireTLS: !LOCAL.has(e.SMTP_HOST!),
    auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  }));
}

/** 보내고 성공 여부를 돌려준다. 실패해도 던지지 않는다 */
export async function sendMail(kind: string, to: string, subject: string, text: string): Promise<boolean> {
  try {
    await smtp().sendMail({ from: env().MAIL_FROM, to: { name: "", address: to }, subject: `[SINGIT] ${subject}`, text, headers: { "Auto-Submitted": "auto-generated" } });
    log.info("mail.sent", { kind });
    return true;
  } catch (e) {
    // 업체 응답 문구에는 받는 주소가 들어 있을 수 있어 코드만 남긴다
    const { code, responseCode } = e as { code?: string; responseCode?: number };
    log.error("mail.failed", { kind, code, responseCode });
    return false;
  }
}
