import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { assertId } from "@/server/services/me";
import { appeal, appealSchema } from "@/server/services/reports";

/** 게시물 당사자의 소명 제출 */
export const POST = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  await enforceRateLimit([RATE.write(user.id)]);
  return appeal(user, params.id, await readJson(req, appealSchema));
});
