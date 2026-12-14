import { api, readJson } from "@/server/http";
import { updateUser, userActionSchema } from "@/server/services/admin";
import { assertId } from "@/server/services/me";

/** 회원 상태(이용 정지/해제)·역할 변경. 사유 필수, 감사 로그 기록 */
export const PATCH = api<{ id: string }, "admin">({ auth: "admin" }, async ({ req, params, user }) => {
  assertId(params.id);
  return updateUser(user, params.id, await readJson(req, userActionSchema));
});
