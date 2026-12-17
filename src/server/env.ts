/**
 * 서버 환경변수. 처음 쓸 때 한 번 검증한다(빌드 시점에 DB 접속 정보가 없어도 빌드는 되게 지연 평가).
 * 값 설명: .env.example
 */
import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

/** compose는 설정하지 않은 값을 빈 문자열로 넘긴다 */
const optional = z.string().trim().optional().transform((v) => v || undefined);

const schema = z
  .object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "DATABASE_URL은 postgresql:// 주소여야 해요"),
  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().min(1).default("./var/uploads"),
  SINGIT_DEMO_MODE: bool.default(false),
  /** auto: https 요청일 때만 Secure 쿠키 */
  COOKIE_SECURE: z.enum(["auto", "true", "false"]).default("auto"),
  /** 요청 제한 배수(검사 환경에서만 조정). 1이 기본 */
  RATE_LIMIT_SCALE: z.coerce.number().positive().default(1),
  FFPROBE_PATH: z.string().default("ffprobe"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** 메일 발송(비밀번호 재설정). SMTP_HOST가 비어 있으면 꺼짐 */
  SMTP_HOST: optional,
  SMTP_PORT: z.preprocess((v) => v || 587, z.coerce.number().int().min(1).max(65535)),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  MAIL_FROM: optional,
  /** 메일 링크에 쓰는 이 서비스의 주소(예: https://example.com). 요청의 Host 헤더를 믿지 않는다 */
  SINGIT_PUBLIC_URL: optional.pipe(z.string().regex(/^https?:\/\/[^/?#\s]+$/).optional()),
  })
  .superRefine((e, ctx) => {
    const need = (path: string) => ctx.addIssue({ code: "custom", path: [path], message: "필요합니다" });
    if (!e.SMTP_HOST) return;
    if (!e.MAIL_FROM) need("MAIL_FROM");
    if (!e.SINGIT_PUBLIC_URL) need("SINGIT_PUBLIC_URL");
    if (!e.SMTP_USER !== !e.SMTP_PASSWORD) need(e.SMTP_USER ? "SMTP_PASSWORD" : "SMTP_USER");
  });

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    // 값 자체는 출력하지 않는다(비밀값 노출 방지)
    throw new Error(`환경변수 설정이 올바르지 않습니다: ${keys}. .env.example을 참고하세요.`);
  }
  cached = parsed.data;
  return cached;
}
