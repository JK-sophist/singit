/**
 * docs/API.md의 '실행 가능한 예시'와 필드 계약을 실제 서버로 대조한다(검수 P2-06).
 * 문서의 요청 본문을 그대로 보낸다. 문서를 고치면 이 파일도 같이 고친다.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { asDemo, futureDate, mrIdOf, newUser, youtubeUrl } from "../support/api";

test("곡 등록 multipart 필드·챌린지 deadlineDate·커버 agree·예약 최대 100이 문서와 같다", async () => {
  const u = await newUser("예시");
  const h = { "x-csrf-token": u.api.csrf };
  // 문서 예시의 최소 필드(파일은 같은 톤에 임의 바이트를 붙여 해시만 다르게)
  const audio = Buffer.concat([readFileSync("demo/media/tone-1001.mp3"), Buffer.from(String(Date.now()))]);
  const mr = Buffer.concat([readFileSync("demo/media/tone-1002.mp3"), Buffer.from(String(Date.now()))]);
  const up = await u.api.ctx.post("/api/songs", {
    headers: h,
    multipart: { audio: { name: "tone-1001.mp3", mimeType: "audio/mpeg", buffer: audio }, mr: { name: "tone-1002.mp3", mimeType: "audio/mpeg", buffer: mr }, title: "예시곡", genre: "발라드", lyrics: "예시 가사", origin: "original", coverOpen: "true", rightsAgree: "true" },
  });
  expect(up.status()).toBe(201);
  const song = (await up.json()).data as { id: string; mrUrl: string };
  // 예전 문서의 `meta` JSON 한 필드로는 등록되지 않는다
  const meta = await u.api.ctx.post("/api/songs", {
    headers: h,
    multipart: { audio: { name: "a.mp3", mimeType: "audio/mpeg", buffer: audio }, meta: JSON.stringify({ title: "x", genre: "발라드", lyrics: "x", origin: "original", rightsAgree: "true" }) },
  });
  expect(meta.status()).toBe(400);

  await (await asDemo("demoadmin")).post(`/api/admin/songs/${song.id}/rights`, { to: "confirmed", reason: "", mrId: mrIdOf(song) });
  // 마감은 다른 검사와 같이 120일 뒤(홈 기본 선택곡 = 마감이 가장 가까운 챌린지 곡. 시연 챌린지보다 가까우면 홈 검사를 흔든다)
  const ch = await u.api.ctx.post("/api/challenges", { headers: h, data: { songId: song.id, title: "예시 챌린지", deadlineDate: futureDate(120), publish: true } });
  expect(ch.status()).toBe(201);
  const chBody = (await ch.json()).data as { challenge?: { deadline: string }; deadline?: string };
  expect(JSON.stringify(chBody)).toMatch(/"deadline":"\d{4}-\d\d-\d\dT14:59:59\.000Z"/); // 한국시간 23:59:59 = UTC 14:59:59
  const old = await u.api.ctx.post("/api/challenges", { headers: h, data: { songId: song.id, title: "예전 필드", deadline: futureDate(120), publish: true } });
  expect(old.status()).toBe(400);

  const singer = await newUser("예시가창");
  const sh = { "x-csrf-token": singer.api.csrf };
  expect((await singer.api.ctx.post("/api/covers", { headers: sh, data: { songId: song.id, url: youtubeUrl(), agree: "true" } })).status()).toBe(400);
  expect((await singer.api.ctx.post("/api/covers", { headers: sh, data: { songId: song.id, url: youtubeUrl(), agree: true } })).status()).toBe(201);

  // 예약 큐 최대 100(101은 400)
  const ids = Array.from({ length: 101 }, () => song.id);
  expect((await singer.api.ctx.put("/api/me/queue", { headers: sh, data: { songIds: ids.slice(0, 100) } })).status()).toBe(200);
  expect((await singer.api.ctx.put("/api/me/queue", { headers: sh, data: { songIds: ids } })).status()).toBe(400);
  // 캐시 정책
  const r = await singer.api.ctx.get("/api/me/queue");
  expect(r.headers()["cache-control"]).toBe("no-store");
});
