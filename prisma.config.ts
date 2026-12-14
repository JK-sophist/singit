// Prisma CLI 설정. .env는 Node 내장 기능으로 읽는다(dotenv 의존성 없음). 이미 설정된 환경변수가 우선한다.
import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
