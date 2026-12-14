import { api, readJson } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { getQueue, queueSchema, setQueue } from "@/server/services/me";

export const GET = api({ auth: "user" }, async ({ user }) => ({ songIds: await getQueue(user) }));

/** 예약 목록 전체 교체(순서 포함) */
export const PUT = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.write(user.id)]);
  const { songIds } = await readJson(req, queueSchema);
  return { songIds: await setQueue(user, songIds) };
});
