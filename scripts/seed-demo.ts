/** 시연 데이터 넣기: bash scripts/db.sh seed-demo (SINGIT_DEMO_MODE=true일 때 setup.sh가 호출) */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedDemo } from "./lib/demo-seed";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다. .env를 확인하세요.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await seedDemo(db, { password: process.env.SINGIT_DEMO_PASSWORD ?? "", log: (m) => console.log(`[seed] ${m}`) });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(`[seed] 실패: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
