import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { createChallenge, createChallengeSchema } from "@/server/services/challenges";

export const POST = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.write(user.id)]);
  return Response.json({ ok: true, data: await createChallenge(user, await readJson(req, createChallengeSchema)) }, { status: 201 });
});
