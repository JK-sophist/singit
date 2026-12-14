/**
 * 파일 저장소. 현재는 로컬 디스크 드라이버만 있다(S3 호환 드라이버는 같은 인터페이스로 추가 예정, 미구현).
 * - 저장 키는 서버가 만든 무작위 ID만 쓴다. 사용자 파일명·경로는 키에 들어가지 않는다.
 * - 키 형식을 검사하고, 최종 경로가 저장 폴더 밖이면 거부한다(경로 조작 방지).
 */
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { env } from "./env";

const KEY_RE = /^[a-z]+\/[0-9a-f]{2}\/[0-9a-f-]{36}\.(mp3|wav|m4a|flac|ogg)$/;

export interface StorageDriver {
  put(key: string, data: Uint8Array): Promise<void>;
  size(key: string): Promise<number>;
  /** start~end(포함) 구간 스트림 */
  stream(key: string, range?: { start: number; end: number }): ReadableStream<Uint8Array>;
  remove(key: string): Promise<void>;
}

export function newStorageKey(kind: "original" | "mr", ext: string): string {
  const id = randomUUID();
  return `${kind === "mr" ? "mr" : "audio"}/${id.slice(0, 2)}/${id}.${ext}`;
}

function rootDir(): string {
  // 업로드 저장소는 실행 시 설정으로 정해지는 바깥 경로라 빌드 추적 대상이 아니다
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), env().STORAGE_LOCAL_DIR);
}

export function resolveKey(key: string): string {
  if (!KEY_RE.test(key)) throw new Error("invalid storage key");
  const root = rootDir();
  const full = path.resolve(/*turbopackIgnore: true*/ root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("storage key escapes root");
  return full;
}

const local: StorageDriver = {
  async put(key, data) {
    const full = resolveKey(key);
    await mkdir(path.dirname(full), { recursive: true, mode: 0o750 });
    const tmp = `${full}.${process.pid}.tmp`;
    await writeFile(tmp, data, { mode: 0o640, flag: "wx" });
    await rename(tmp, full);
  },
  async size(key) {
    return (await stat(resolveKey(key))).size;
  },
  stream(key, range) {
    const s = createReadStream(resolveKey(key), range ? { start: range.start, end: range.end } : undefined);
    return Readable.toWeb(s) as ReadableStream<Uint8Array>;
  },
  async remove(key) {
    await unlink(resolveKey(key)).catch(() => undefined);
  },
};

export function storage(): StorageDriver {
  // STORAGE_DRIVER는 현재 local만 허용(env.ts에서 검증)
  return local;
}
