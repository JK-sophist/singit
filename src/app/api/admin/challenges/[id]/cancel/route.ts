import { api, readJson } from "@/server/http";
import { cancelChallenge, cancelChallengeSchema } from "@/server/services/admin";
import { assertId } from "@/server/services/me";

export const POST = api<{ id: string }, "admin">({ auth: "admin" }, async ({ req, params, user }) => {
  assertId(params.id);
  return cancelChallenge(user, params.id, await readJson(req, cancelChallengeSchema));
});
