import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/server/db";
import { api } from "@/server/http";

/** 상태 확인: DB 연결과 지금 제공 중인 빌드 ID(검수 대상과 수정본이 같은지 확인용, 재검수 R01) */
export const GET = api({}, async () => {
  let database = "ok";
  try {
    await db().$queryRaw`SELECT 1`;
  } catch {
    database = "error";
  }
  const dist = process.env.SINGIT_DIST_DIR || ".next";
  const buildId = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), dist, "BUILD_ID"), "utf8").then((s) => s.trim(), () => null);
  return { status: database === "ok" ? "ok" : "degraded", database, buildId };
});
