/** Prisma 클라이언트 단일 인스턴스(프로세스당 연결 풀 하나). */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const g = globalThis as unknown as { __singitPrisma?: PrismaClient };

export function db(): PrismaClient {
  if (!g.__singitPrisma) {
    const adapter = new PrismaPg({ connectionString: env().DATABASE_URL, max: 10 });
    g.__singitPrisma = new PrismaClient({ adapter });
  }
  return g.__singitPrisma;
}
