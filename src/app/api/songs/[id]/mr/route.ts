import { MAX_AUDIO_BYTES } from "@/lib/domain";
import { ApiError, badRequest } from "@/server/errors";
import { api } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { assertId } from "@/server/services/me";
import { setMr } from "@/server/services/songs";

/** 소유자: MR 등록·교체(multipart, 필드 mr). 권리 확인 전에만(D-53) */
export const POST = api<{ id: string }, "user">({ auth: "user" }, async ({ req, params, user }) => {
  assertId(params.id);
  await enforceRateLimit([RATE.upload(user.id)]);
  const len = Number(req.headers.get("content-length") ?? "NaN");
  if (!Number.isFinite(len)) throw new ApiError(411, "LENGTH_REQUIRED", "파일 크기를 알 수 없어요.");
  if (len > MAX_AUDIO_BYTES + 64 * 1024) throw new ApiError(413, "TOO_LARGE", "30MB 이하 파일만 올릴 수 있어요.");
  const form = await req.formData().catch(() => null);
  const f = form?.get("mr");
  if (!f || typeof f === "string" || f.size === 0) throw badRequest("MR 파일을 고르세요.", { mr: "MR 파일을 고르세요." });
  return setMr(user, params.id, { name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) });
});
