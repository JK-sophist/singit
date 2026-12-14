import { api, readJson } from "@/server/http";
import { assertId } from "@/server/services/me";
import { getSongBundle, songPatchSchema, updateSong } from "@/server/services/songs";

export const GET = api<{ id: string }>({}, async ({ params, user }) => {
  assertId(params.id);
  return getSongBundle(params.id, user);
});

/** 소유자: 커버 허용 여부·가사 수정 */
export const PATCH = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  return updateSong(user, params.id, await readJson(req, songPatchSchema, 16 * 1024));
});
