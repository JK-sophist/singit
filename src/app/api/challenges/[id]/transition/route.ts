import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { transition, transitionSchema } from "@/server/services/challenges";
import { assertId } from "@/server/services/me";

/** 상태 전이: open | closed | selected(선정 커버 포함) | cancelled */
export const POST = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  await enforceRateLimit([RATE.write(user.id)]);
  return transition(user, params.id, await readJson(req, transitionSchema));
});
