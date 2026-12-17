/** 메일 등록값 검사와 환경변수 파일 고치기. 메일 항목 말고는 건드리지 않는다 */
export const MAIL_KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM", "SINGIT_PUBLIC_URL"] as const;
export type MailConfig = Record<(typeof MAIL_KEYS)[number], string>;
export const EMPTY_MAIL: MailConfig = { SMTP_HOST: "", SMTP_PORT: "587", SMTP_USER: "", SMTP_PASSWORD: "", MAIL_FROM: "", SINGIT_PUBLIC_URL: "" };

/** 잘못된 항목 설명. 값은 넣지 않는다 */
export function mailConfigErrors(c: MailConfig, opts: { https: boolean }): string[] {
  const e: string[] = [];
  if (!/^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(c.SMTP_HOST)) e.push("SMTP 서버 주소: 업체가 알려 준 이름만 적으세요(예: smtp.example.com)");
  if (!/^\d{1,5}$/.test(c.SMTP_PORT) || +c.SMTP_PORT < 1 || +c.SMTP_PORT > 65535) e.push("포트: 1~65535 숫자");
  if (!c.SMTP_USER !== !c.SMTP_PASSWORD) e.push("SMTP 사용자와 비밀번호는 둘 다 있거나 둘 다 없어야 합니다");
  if (!/^([^<>@]+<)?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(c.MAIL_FROM) || c.MAIL_FROM.includes("<") !== c.MAIL_FROM.endsWith(">")) e.push("보내는 사람: no-reply@example.com 또는 SINGIT <no-reply@example.com>");
  if (!/^https?:\/\/[^/?#\s]+$/.test(c.SINGIT_PUBLIC_URL) || (opts.https && !c.SINGIT_PUBLIC_URL.startsWith("https:"))) e.push(`서비스 주소: ${opts.https ? "https://" : "http(s)://"}로 시작하고 끝에 / 없이`);
  for (const k of MAIL_KEYS) {
    if (/['\r\n\0]/.test(c[k])) e.push(`${k}: 작은따옴표·줄바꿈은 쓸 수 없습니다`);
    // 개발 서버(.env)는 Next.js가 $를 변수로 바꿔 읽어 값이 달라진다
    if (!opts.https && c[k].includes("$")) e.push(`${k}: 개발용 .env에서는 $를 쓸 수 없습니다`);
  }
  return e;
}

export function updateEnvText(text: string, c: MailConfig): string {
  const left = new Set<string>(MAIL_KEYS);
  const line = (k: string) => `${k}=${c[k as keyof MailConfig] ? `'${c[k as keyof MailConfig]}'` : ""}`;
  const out = text.replace(/\n+$/, "").split("\n").flatMap((l) => {
    const k = /^(?:export\s+)?([A-Z_]+)=/.exec(l)?.[1];
    if (!k || !(MAIL_KEYS as readonly string[]).includes(k)) return [l];
    return left.delete(k) ? [line(k)] : []; // 같은 항목이 두 번 있으면 하나만
  });
  return [...out, ...[...left].map(line)].join("\n") + "\n";
}
