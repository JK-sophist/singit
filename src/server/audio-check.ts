/**
 * 업로드 음원 서버 검증: 크기 → 확장자 → MIME → 매직바이트 → ffprobe(실제 디코딩 가능한 오디오인지).
 * ffprobe는 셸 없이 execFile로, 시간 제한을 두고 실행한다. 입력은 서버가 만든 전용 임시 폴더의 고정 이름 파일이며
 * 검사 후 바로 지운다(사용자 파일명은 경로에 쓰지 않음).
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MAX_AUDIO_BYTES, sniffAudio, type AudioKind } from "@/lib/domain";
import { env } from "./env";
import { badRequest, ApiError } from "./errors";

export const EXT_OK: Record<string, AudioKind> = { mp3: "mp3", wav: "wav", m4a: "m4a", flac: "flac", ogg: "ogg" };
export const MIME_BY_KIND: Record<AudioKind, string[]> = {
  mp3: ["audio/mpeg", "audio/mp3"],
  wav: ["audio/wav", "audio/x-wav", "audio/wave"],
  m4a: ["audio/mp4", "audio/x-m4a", "audio/m4a"],
  flac: ["audio/flac", "audio/x-flac"],
  ogg: ["audio/ogg"],
};
export const SERVE_MIME: Record<AudioKind, string> = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", flac: "audio/flac", ogg: "audio/ogg" };
/** ffprobe format_name에 포함돼야 하는 이름 */
const FORMAT_NAME: Record<AudioKind, RegExp> = {
  mp3: /(^|,)mp3(,|$)/,
  wav: /(^|,)wav(,|$)/,
  m4a: /(^|,)(mov|mp4|m4a)(,|$)/,
  flac: /(^|,)flac(,|$)/,
  ogg: /(^|,)ogg(,|$)/,
};
export const MIN_DURATION_MS = 1000;
export const MAX_DURATION_MS = 20 * 60 * 1000;

export interface AudioInfo {
  kind: AudioKind;
  mime: string;
  durationMs: number;
}

export function checkFileMeta(name: string, size: number, mime: string): AudioKind {
  if (size === 0) throw badRequest("빈 파일이에요. 다른 파일을 골라 주세요.");
  if (size > MAX_AUDIO_BYTES) throw new ApiError(413, "TOO_LARGE", "30MB 이하 파일만 올릴 수 있어요.");
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const kind = EXT_OK[ext];
  if (!kind || !name.includes(".")) throw badRequest("MP3, WAV, M4A, FLAC, OGG 음원만 올릴 수 있어요.");
  const type = mime.toLowerCase().split(";")[0].trim();
  if (type && type !== "application/octet-stream" && !MIME_BY_KIND[kind].includes(type)) {
    throw badRequest("파일 형식과 확장자가 맞지 않아요.");
  }
  return kind;
}

interface ProbeOut {
  streams?: { codec_type?: string; disposition?: { attached_pic?: number } }[];
  format?: { format_name?: string; duration?: string };
}

export async function ffprobe(data: Uint8Array): Promise<ProbeOut> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "singit-probe-"));
  const file = path.join(dir, "input");
  try {
    await writeFile(file, data, { mode: 0o600 });
    return await new Promise<ProbeOut>((resolve, reject) => {
      execFile(
        env().FFPROBE_PATH,
        ["-v", "error", "-hide_banner", "-print_format", "json", "-show_format", "-show_streams", "--", file],
        { timeout: 15_000, maxBuffer: 1024 * 1024, windowsHide: true },
        (err, stdout) => {
          if (err) return reject(err);
          try {
            resolve(JSON.parse(stdout) as ProbeOut);
          } catch (e) {
            reject(e);
          }
        },
      );
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** 이름·크기·MIME·매직바이트·ffprobe 모두 통과해야 한다 */
export async function verifyAudio(name: string, mime: string, data: Uint8Array): Promise<AudioInfo> {
  const kind = checkFileMeta(name, data.byteLength, mime);
  const sniffed = sniffAudio(data.subarray(0, 64));
  if (!sniffed) throw badRequest("파일 내용이 음원 형식이 아니에요. 확장자만 바꾼 파일은 올릴 수 없어요.");
  if (sniffed !== kind) throw badRequest("파일 내용과 확장자가 맞지 않아요.");
  let probe: ProbeOut;
  try {
    probe = await ffprobe(data);
  } catch {
    throw badRequest("음원을 읽을 수 없어요. 손상되지 않은 파일인지 확인해 주세요.");
  }
  const streams = probe.streams ?? [];
  const audio = streams.filter((s) => s.codec_type === "audio");
  const video = streams.filter((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (audio.length === 0) throw badRequest("오디오 트랙이 없는 파일이에요.");
  if (video.length > 0) throw badRequest("영상이 포함된 파일은 올릴 수 없어요. 음원 파일만 올려 주세요.");
  if (!FORMAT_NAME[kind].test(probe.format?.format_name ?? "")) throw badRequest("파일 내용과 확장자가 맞지 않아요.");
  const durationMs = Math.round(Number(probe.format?.duration ?? "0") * 1000);
  if (!Number.isFinite(durationMs) || durationMs < MIN_DURATION_MS) throw badRequest("1초 이상인 음원만 올릴 수 있어요.");
  if (durationMs > MAX_DURATION_MS) throw badRequest("20분 이하 음원만 올릴 수 있어요.");
  return { kind, mime: SERVE_MIME[kind], durationMs };
}
