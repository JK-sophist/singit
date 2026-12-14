import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { editChallenge, editChallengeSchema, getChallengeBundle } from "@/server/services/challenges";
import { assertId } from "@/server/services/me";

export const GET = api<{ id: string }>({}, async ({ params, user }) => {
  assertId(params.id);
  return getChallengeBundle(params.id, user);
});

export const PATCH = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  await enforceRateLimit([RATE.write(user.id)]);
  return editChallenge(user, params.id, await readJson(req, editChallengeSchema));
});
