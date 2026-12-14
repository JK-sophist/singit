import { api, readJson } from "@/server/http";
import { reviewRights, rightsReviewSchema } from "@/server/services/admin";
import { assertId } from "@/server/services/me";

/** 권리 확인: confirmed(공개) | rejected(보완 요청, 사유 필수) */
export const POST = api<{ id: string }, "admin">({ auth: "admin" }, async ({ req, params, user }) => {
  assertId(params.id);
  return reviewRights(user, params.id, await readJson(req, rightsReviewSchema));
});
