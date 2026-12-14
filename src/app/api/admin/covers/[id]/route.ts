import { api, readJson } from "@/server/http";
import { coverModerationSchema, moderateCover } from "@/server/services/admin";
import { assertId } from "@/server/services/me";

/** 커버 숨김(removed)·복구(valid). 사유 필수 */
export const POST = api<{ id: string }, "admin">({ auth: "admin" }, async ({ req, params, user }) => {
  assertId(params.id);
  return moderateCover(user, params.id, await readJson(req, coverModerationSchema));
});
