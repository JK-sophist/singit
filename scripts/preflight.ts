/**
 * 실증 배포 전 점검: bash scripts/pilot.sh check
 * 위험한 설정이나 시연 데이터가 남아 있으면 종료코드 1. 값(비밀번호 등)은 출력하지 않는다.
 * 법률·약관처럼 프로그램이 확인할 수 없는 조건은 docs/DEPLOYMENT.md에 있다.
 */
import { execFileSync } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { LEGAL_STATUS } from "../src/content/legal";
import { PrismaClient } from "../src/generated/prisma/client";

let failed = 0;
const row = (level: "통과" | "실패" | "주의", what: string, detail = "") => {
  if (level === "실패") failed++;
  console.log(`[${level}] ${what}${detail ? ` — ${detail}` : ""}`);
};
const check = (ok: boolean, what: string, detail = "") => row(ok ? "통과" : "실패", what, ok ? "" : detail);

async function main() {
  const e = process.env;
  const url = new URL(e.DATABASE_URL ?? "postgresql://x");
  check(e.SINGIT_DEMO_MODE !== "true", "시연 모드 꺼짐", "SINGIT_DEMO_MODE=false로 두세요");
  check(e.COOKIE_SECURE === "true", "쿠키 Secure 고정", "COOKIE_SECURE=true로 두세요");
  check((e.RATE_LIMIT_SCALE ?? "1") === "1", "요청 제한 배수 1", "검사용 배수가 남아 있습니다");
  check(url.password.length >= 20 && !/CHANGE_ME/i.test(url.password), "DB 비밀번호 길이", "20자 이상 무작위 값으로 바꾸세요");
  if (!e.SMTP_HOST) row("주의", "메일 발송 꺼짐", "비밀번호를 잊은 회원이 스스로 재설정할 수 없습니다(등록: bash scripts/pilot.sh mail register)");
  else {
    check(!!e.MAIL_FROM && /^https:\/\/[^/?#\s]+$/.test(e.SINGIT_PUBLIC_URL ?? "") && !e.SMTP_USER === !e.SMTP_PASSWORD, "메일 발송 설정", "MAIL_FROM, https SINGIT_PUBLIC_URL, SMTP_USER·SMTP_PASSWORD를 확인하세요");
  }
  try {
    execFileSync(e.FFPROBE_PATH ?? "ffprobe", ["-version"], { stdio: "ignore" });
    row("통과", "ffprobe 실행");
  } catch {
    row("실패", "ffprobe 실행", "음원 검사를 할 수 없습니다");
  }
  await access(e.STORAGE_LOCAL_DIR ?? "", constants.R_OK).then(
    () => row("통과", "업로드 저장소 읽기"),
    () => row("실패", "업로드 저장소 읽기", "STORAGE_LOCAL_DIR을 확인하세요"),
  );

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
  try {
    const pending = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL`;
    check(Number(pending[0].n) === 0, "마이그레이션 완료", "끝나지 않은 마이그레이션이 있습니다");
    const demo = (await db.user.count({ where: { isDemo: true } })) + (await db.song.count({ where: { isDemo: true } }));
    check(demo === 0, "시연 데이터 없음", `시연 계정·곡 ${demo}건이 운영 DB에 있습니다`);
    check((await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) > 0, "운영자 계정", "bash scripts/pilot.sh admin create …");
    const test = await db.user.count({ where: { email: { endsWith: "@example.test" } } });
    if (test) row("주의", "리허설 계정이 남아 있음", `@example.test ${test}개. 공개 서버는 새 볼륨으로 시작하세요`);
    const role = await db.$queryRaw<{ bad: boolean }[]>`SELECT rolsuper OR has_table_privilege('singit_app', '"AuditLog"', 'UPDATE,DELETE,TRUNCATE') OR pg_has_role('singit_app', 'singit', 'MEMBER') AS bad FROM pg_roles WHERE rolname = 'singit_app'`;
    check(role.length === 1 && !role[0].bad, "앱 DB 계정 권한 최소화", "pilot.sh up을 다시 실행하세요");
    const trg = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_trigger WHERE tgrelid = '"AuditLog"'::regclass AND NOT tgisinternal AND tgenabled <> 'D'`;
    check(Number(trg[0].n) > 0, "감사 로그 수정·삭제 차단", "DB 트리거가 없거나 꺼져 있습니다");
  } finally {
    await db.$disconnect();
  }

  const local = (e.SINGIT_SITE_ADDRESS ?? "localhost") === "localhost";
  if (LEGAL_STATUS === "draft") row(local ? "주의" : "실패", "약관·개인정보 안내가 초안", "법률 검토 뒤 src/content/legal.ts를 확정하세요");
  if ((e.SINGIT_SITE_ADDRESS ?? "localhost") === "localhost") row("주의", "접속 주소가 localhost(리허설)");
  else if (!(Number(e.SINGIT_HSTS_SECONDS) > 0)) row("주의", "HSTS 꺼짐", "HTTPS 확인 뒤 SINGIT_HSTS_SECONDS를 올리세요");
  row("주의", "사람이 확인할 공개 전 조건", "약관·개인정보 법률 검토, 공개 승인, 백업 예약 (docs/DEPLOYMENT.md)");
  console.log(failed ? `\n점검 실패 ${failed}건` : "\n자동 점검 통과");
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(`[preflight] 점검을 끝내지 못했습니다: ${err instanceof Error ? err.message.split("\n")[0] : "알 수 없는 오류"}`);
  process.exit(1);
});
