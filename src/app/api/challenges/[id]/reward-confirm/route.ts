import { z } from "zod";
import { api, readJson } from "@/server/http";
import { setRewardConfirmed } from "@/server/services/challenges";
import { assertId } from "@/server/services/me";

/** 보상 당사자 자율 확인 표시. SINGIT은 지급 여부를 검증하거나 보증하지 않는다. */
export const POST = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  const { value } = await readJson(req, z.object({ value: z.boolean() }));
  return setRewardConfirmed(user, params.id, value);
});
