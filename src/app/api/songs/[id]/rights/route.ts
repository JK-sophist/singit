import { api, readJson } from "@/server/http";
import { assertId } from "@/server/services/me";
import { resubmitRights, rightsResubmitSchema } from "@/server/services/songs";

/** 소유자: 권리 정보 보완 제출 → 다시 확인 대기 */
export const POST = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  return resubmitRights(user, params.id, await readJson(req, rightsResubmitSchema));
});
