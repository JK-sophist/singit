import { z } from "zod";
import { api, parseWith, queryOf } from "@/server/http";
import { duplicateCheck } from "@/server/services/songs";

/** 등록 전 동일 파일 확인(내부 경고용, 권리 판정 아님). 비공개 곡의 제목은 알려 주지 않는다. */
export const GET = api({ auth: "user" }, async ({ req }) => {
  const { sha256 } = parseWith(z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/, "해시 형식이 올바르지 않아요.") }), queryOf(req));
  return duplicateCheck(sha256);
});
