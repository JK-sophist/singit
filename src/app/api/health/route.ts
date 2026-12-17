import path from "node:path";
import { access, constants, mkdir, readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { api } from "@/server/http";
import { env } from "@/server/env";

/** 상태 확인: DB 연결·업로드 저장소 쓰기(하나라도 안 되면 503 → 배포 감시가 장애로 본다)와 지금 제공 중인 빌드 ID(검수 대상과 수정본이 같은지 확인용, 재검수 R01) */
export const GET = api({}, async () => {
  let database = "ok";
  try {
    await db().$queryRaw`SELECT 1`;
  } catch {
    database = "error";
  }
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), env().STORAGE_LOCAL_DIR);
  const storage = await mkdir(dir, { recursive: true, mode: 0o750 })
    .then(() => access(dir, constants.W_OK))
    .then(() => "ok", () => "error");
  const dist = process.env.SINGIT_DIST_DIR || ".next";
  const buildId = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), dist, "BUILD_ID"), "utf8").then((s) => s.trim(), () => null);
  const ok = database === "ok" && storage === "ok";
  return NextResponse.json({ ok, data: { status: ok ? "ok" : "degraded", database, storage, buildId } }, { status: ok ? 200 : 503 });
});
