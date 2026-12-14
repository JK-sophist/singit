import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { createReport, reportSchema } from "@/server/services/reports";

export const POST = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.report(user.id)]);
  return Response.json({ ok: true, data: await createReport(user, await readJson(req, reportSchema)) }, { status: 201 });
});
