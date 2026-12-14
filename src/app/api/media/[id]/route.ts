/** 음원 스트리밍. 공개 곡이거나(소유자·운영자는 비공개 곡도) 접근 가능. Range 요청 지원. */
import { db } from "@/server/db";
import { ApiError, notFound } from "@/server/errors";
import { api } from "@/server/http";
import { canSeeSong } from "@/server/services/common";
import { assertId } from "@/server/services/me";
import { storage } from "@/server/storage";

export const GET = api<{ id: string }>({}, async ({ req, params, user }) => {
  assertId(params.id);
  const m = await db().mediaFile.findUnique({ where: { id: params.id }, include: { songAsAudio: true, songAsMr: true } });
  if (!m) throw notFound();
  const song = m.songAsAudio ?? m.songAsMr;
  const allowed = song ? canSeeSong(song, user) : !!user && (user.id === m.ownerId || user.role === "ADMIN");
  if (!allowed) throw notFound(); // 비공개 음원은 존재 여부도 알리지 않는다
  const size = await storage().size(m.storageKey);
  const headers: Record<string, string> = {
    "content-type": m.mime,
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    "content-disposition": "inline",
    "cache-control": "private, no-cache",
    "cross-origin-resource-policy": "same-origin",
  };
  const range = req.headers.get("range");
  if (range) {
    const mt = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    let start = mt && mt[1] !== "" ? Number(mt[1]) : NaN;
    let end = mt && mt[2] !== "" ? Number(mt[2]) : size - 1;
    if (mt && mt[1] === "" && mt[2] !== "") {
      start = Math.max(0, size - Number(mt[2]));
      end = size - 1;
    }
    if (!mt || !Number.isFinite(start) || start > end || start >= size) {
      throw new ApiError(416, "RANGE", "요청한 구간이 올바르지 않아요.", undefined, { "content-range": `bytes */${size}` });
    }
    end = Math.min(end, size - 1);
    return new Response(storage().stream(m.storageKey, { start, end }), {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) },
    });
  }
  return new Response(storage().stream(m.storageKey), { status: 200, headers: { ...headers, "content-length": String(size) } });
});
