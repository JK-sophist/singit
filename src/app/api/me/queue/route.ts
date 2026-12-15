import { ApiError } from "@/server/errors";
import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { getQueue, queueSchema, setQueue } from "@/server/services/me";

export const GET = api({ auth: "user" }, async ({ user }) => ({ songIds: await getQueue(user) }));

/** 예약 목록 전체 교체(순서 포함) */
export const PUT = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.write(user.id)]);
  const { songIds, ownerId } = await readJson(req, queueSchema);
  if (ownerId !== undefined && ownerId !== user.id) throw new ApiError(409, "OWNER_MISMATCH", "다른 계정의 예약 저장 요청이라 반영하지 않았어요.");
  return { songIds: await setQueue(user, songIds) };
});
