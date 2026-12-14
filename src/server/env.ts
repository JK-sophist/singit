/**
 * 서버 환경변수. 처음 쓸 때 한 번 검증한다(빌드 시점에 DB 접속 정보가 없어도 빌드는 되게 지연 평가).
 * 값 설명: .env.example
 */
import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const schema = z.object({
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
