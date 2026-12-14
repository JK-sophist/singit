import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { coverSchema, createCover } from "@/server/services/covers";

/** SNS 커버 링크 등록. 서버는 주소 형식만 검사하고 그 주소로 요청하지 않는다. */
export const POST = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.cover(user.id)]);
  return Response.json({ ok: true, data: await createCover(user, await readJson(req, coverSchema)) }, { status: 201 });
});
