import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { proofSchema, requestTestProof } from "@/server/services/me";

/** 등록시점 증명 신청. 결제·외부 타임스탬프 미연동 → 항상 TEST 증명서 */
export const POST = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.write(user.id)]);
  const { songId } = await readJson(req, proofSchema);
  return Response.json({ ok: true, data: await requestTestProof(user, songId) }, { status: 201 });
});
