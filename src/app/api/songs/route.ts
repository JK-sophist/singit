import { badRequest, ApiError } from "@/server/errors";
import { api, parseWith, queryOf } from "@/server/http";
import { enforceRateLimit, RATE } from "@/server/rate-limit";
import { createSong, searchSchema, searchSongs, songFieldsSchema, type UploadedFile } from "@/server/services/songs";
import { MAX_AUDIO_BYTES } from "@/lib/domain";

/** 공개 곡 검색: ?q=&genre=&filter=&number= */
export const GET = api({}, async ({ req }) => searchSongs(parseWith(searchSchema, queryOf(req))));

const MAX_BODY = MAX_AUDIO_BYTES * 2 + 256 * 1024;

async function fileOf(v: FormDataEntryValue | null): Promise<UploadedFile | null> {
  if (!v || typeof v === "string") return null;
  if (v.size === 0) return null;
  return { name: v.name, type: v.type, data: new Uint8Array(await v.arrayBuffer()) };
}

/** 곡 등록(multipart/form-data): audio(필수), mr(필수, D-53), 곡·권리 정보 */
export const POST = api({ auth: "user" }, async ({ req, user }) => {
  await enforceRateLimit([RATE.upload(user.id)]);
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data")) throw badRequest("파일 업로드 형식으로 보내 주세요.");
  const len = Number(req.headers.get("content-length") ?? "NaN");
  if (!Number.isFinite(len)) throw new ApiError(411, "LENGTH_REQUIRED", "파일 크기를 알 수 없어요.");
  if (len > MAX_BODY) throw new ApiError(413, "TOO_LARGE", "30MB 이하 파일만 올릴 수 있어요.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("업로드 내용을 읽을 수 없어요.");
  }
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") fields[k] = v;
  const parsed = parseWith(songFieldsSchema, fields);
  const audio = await fileOf(form.get("audio"));
  if (!audio) throw badRequest("원곡 음원 파일을 고르세요.", { audio: "원곡 음원 파일을 고르세요." });
  const mr = await fileOf(form.get("mr"));
  if (!mr) throw badRequest("MR 파일을 고르세요.", { mr: "MR 파일을 고르세요. 가창자가 MR에 맞춰 불러요." });
  return Response.json({ ok: true, data: await createSong(user, parsed, audio, mr) }, { status: 201 });
});
