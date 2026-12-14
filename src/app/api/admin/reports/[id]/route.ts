import { api, readJson } from "@/server/http";
import { assertId } from "@/server/services/me";
import { actOnReport, reportActionSchema } from "@/server/services/reports";

/** 신고 처리: review | takedown | dismiss | restore(소명 수용) | uphold(소명 기각) */
export const POST = api<{ id: string }, "admin">({ auth: "admin" }, async ({ req, params, user }) => {
  assertId(params.id);
  return actOnReport(user, params.id, await readJson(req, reportActionSchema));
});
