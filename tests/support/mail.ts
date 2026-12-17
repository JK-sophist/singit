import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";

/** 검사용 메일 서버(127.0.0.1). 받은 메일을 .run/test-mail에 파일로 둔다. 바깥으로 보내지 않는다 */
export const MAIL_PORT = Number(process.env.E2E_MAIL_PORT ?? 3125);
const DIR = ".run/test-mail";

export function startMailSink(): Promise<() => Promise<void>> {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  let seq = 0;
  const server = createServer((sock) => {
    let buf = "";
    let to = "";
    let data = false;
    const say = (s: string) => sock.write(`${s}\r\n`);
    sock.on("error", () => undefined);
    say("220 test");
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      for (;;) {
        const end = data ? buf.indexOf("\r\n.\r\n") : buf.indexOf("\r\n");
        if (end < 0) return;
        const line = buf.slice(0, end);
        buf = buf.slice(end + (data ? 5 : 2));
        if (data) {
          writeFileSync(`${DIR}/${String(++seq).padStart(5, "0")}.json`, JSON.stringify({ to, raw: line }));
          data = false;
          say("250 ok");
        } else if (/^RCPT TO:/i.test(line)) {
          to = /<([^>]*)>/.exec(line)?.[1] ?? "";
          say("250 ok");
        } else if (/^DATA/i.test(line)) {
          data = true;
          say("354 go");
        } else if (/^QUIT/i.test(line)) {
          say("221 bye");
          sock.end();
        } else say("250 ok");
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(MAIL_PORT, "127.0.0.1", () => resolve(() => new Promise((r) => server.close(() => r()))));
  });
}

function body(raw: string): string {
  const at = raw.indexOf("\r\n\r\n");
  const enc = /content-transfer-encoding:\s*(\S+)/i.exec(raw.slice(0, at))?.[1].toLowerCase();
  const text = raw.slice(at + 4);
  if (enc === "base64") return Buffer.from(text, "base64").toString("utf8");
  if (enc === "quoted-printable") return Buffer.from(text.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
  return text;
}

export const mailsTo = (email: string): string[] =>
  readdirSync(DIR)
    .sort()
    .flatMap((f) => {
      try {
        const m = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as { to: string; raw: string };
        return m.to === email ? [body(m.raw)] : [];
      } catch {
        return []; // 쓰는 중인 파일
      }
    });

/** n번째 재설정 메일의 링크를 기다린다 */
export async function resetLink(email: string, n = 1): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const links = mailsTo(email).flatMap((b) => /https?:\/\/\S+#token=[\w-]{43}/.exec(b)?.[0] ?? []);
    if (links.length >= n) return links[n - 1];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("재설정 메일이 오지 않았습니다");
}
