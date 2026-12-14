/**
 * 구조화 로그(JSON 한 줄). 비밀번호·토큰·쿠키·인증 헤더는 값 대신 [redacted]로 남긴다.
 * 이메일은 앞 두 글자만 남긴다.
 */
import { env } from "./env";

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SECRET_KEY = /pass(word)?|token|secret|cookie|authorization|session|csrf/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[depth]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    if (value instanceof Error) return { name: value.name, message: value.message };
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(k)) out[k] = "[redacted]";
      else if (/email/i.test(k) && typeof v === "string") out[k] = maskEmail(v);
      else out[k] = redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "[email]";
  return `${user.slice(0, 2)}***@${domain}`;
}

function write(level: Level, event: string, fields: Record<string, unknown> = {}) {
  let min: Level = "info";
  try {
    min = env().LOG_LEVEL;
  } catch {
    /* env 미설정 시 기본 */
  }
  if (ORDER[level] < ORDER[min]) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...(redact(fields) as object) });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const log = {
  debug: (e: string, f?: Record<string, unknown>) => write("debug", e, f),
  info: (e: string, f?: Record<string, unknown>) => write("info", e, f),
  warn: (e: string, f?: Record<string, unknown>) => write("warn", e, f),
  error: (e: string, f?: Record<string, unknown>) => write("error", e, f),
};
