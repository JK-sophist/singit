/**
 * 검사용 DB 초기화 + 시연 데이터 시드. Playwright globalSetup과 scripts/test.sh가 호출한다.
 * - DATABASE_URL의 DB 이름이 _test로 끝나지 않으면 거부한다(운영·개발 DB 보호).
 * - STORAGE_LOCAL_DIR이 var/uploads-test 또는 var/uploads-…-test가 아니면 거부한다(실제 업로드 파일 보호).
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { resetTestDatabase, seedDemo } from "./lib/demo-seed";

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url) throw new Error("DATABASE_URL이 없습니다.");
  const dir = path.resolve(process.cwd(), process.env.STORAGE_LOCAL_DIR ?? "");
  const rel = path.relative(process.cwd(), dir);
  if (!/^var\/uploads(-[a-z0-9]+)*-test$/.test(rel)) throw new Error("검사용 저장소(var/uploads-…-test)가 아닙니다.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await resetTestDatabase(db, url);
    await rm(dir, { recursive: true, force: true });
    await seedDemo(db, { password: process.env.SINGIT_DEMO_PASSWORD ?? "", log: (m) => console.log(`[test-db] ${m}`) });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(`[test-db] 실패: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
