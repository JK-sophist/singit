/**
 * 앱 전용 DB 계정(singit_app)을 만들고 필요한 권한만 준다. 실증 구성에서 마이그레이션 직후 매번 실행(여러 번 실행해도 같음).
 * 표 소유자가 아니므로 감사 로그 트리거를 끄거나, 표를 비우거나(TRUNCATE) 구조를 바꿀 수 없다.
 */
import pg from "pg";

async function main() {
  const password = process.env.SINGIT_APP_DB_PASSWORD ?? "";
  if (password.length < 20) throw new Error("SINGIT_APP_DB_PASSWORD(20자 이상)가 필요합니다.");
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("BEGIN");
    if (!(await c.query("SELECT 1 FROM pg_roles WHERE rolname = 'singit_app'")).rowCount) await c.query("CREATE ROLE singit_app");
    await c.query(`ALTER ROLE singit_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${c.escapeLiteral(password)}`);
    await c.query("GRANT USAGE ON SCHEMA public TO singit_app");
    await c.query("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM singit_app");
    await c.query("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO singit_app");
    await c.query("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO singit_app");
    // 추가만 하는 기록
    await c.query(`REVOKE UPDATE, DELETE ON "AuditLog", "Consent" FROM singit_app`);
    await c.query(`REVOKE ALL ON "_prisma_migrations" FROM singit_app`);
    await c.query("COMMIT");
    console.log("[db-role] singit_app 권한 적용");
  } finally {
    await c.end();
  }
}
main().catch((e) => {
  console.error(`[db-role] 실패: ${e instanceof Error ? e.message : "알 수 없는 오류"}`);
  process.exit(1);
});
