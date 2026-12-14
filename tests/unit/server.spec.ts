import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import "../support/env";
import { validateSnsUrl } from "../../src/lib/domain";
import { checkFileMeta, verifyAudio } from "../../src/server/audio-check";
import { ApiError } from "../../src/server/errors";
import { maskEmail, redact } from "../../src/server/log";
import { hashPassword, verifyPassword } from "../../src/server/password";
import { newStorageKey, resolveKey } from "../../src/server/storage";

/** 서버 모듈 단위 검사: 비밀번호 저장, 로그 가림, 파일 검증, 저장 경로, SNS 주소 키 */

test.describe("비밀번호 저장(scrypt)", () => {
  test("평문을 저장하지 않고, 같은 비밀번호도 매번 다른 값이며, 맞는 비밀번호만 통과한다", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).not.toContain("correct horse battery");
    expect(a).not.toBe(b); // 솔트
    expect(a).toMatch(/^scrypt\$/);
    expect(await verifyPassword("correct horse battery", a)).toBe(true);
    expect(await verifyPassword("correct horse batterx", a)).toBe(false);
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
  });
});

test.describe("로그의 개인정보·인증정보 가림", () => {
  test("비밀번호·토큰·쿠키·세션·CSRF 키는 값 대신 [redacted], 이메일은 앞 두 글자만", () => {
    const out = redact({
      email: "tester@example.com",
      password: "hunter2hunter2",
      nested: { sessionToken: "abc", Cookie: "singit_session=xyz", authorization: "Bearer t", csrf: "c", ok: 1 },
      list: [{ newPassword: "p" }],
    }) as Record<string, unknown>;
    const text = JSON.stringify(out);
    for (const secret of ["hunter2hunter2", "abc", "singit_session=xyz", "Bearer t", "tester@"]) expect(text).not.toContain(secret);
    expect(out.email).toBe("te***@example.com");
    expect((out.nested as Record<string, unknown>).ok).toBe(1);
    expect(maskEmail("no-at-sign")).toBe("[email]");
  });
});

test.describe("업로드 파일 검증", () => {
  const tone = new Uint8Array(readFileSync(path.join(process.cwd(), "demo/media/tone-1001.mp3")));
  let dir = "";
  const make = (name: string, args: string[]) => {
    const out = path.join(dir, name);
    execFileSync("ffmpeg", ["-v", "error", "-y", ...args, out]);
    return new Uint8Array(readFileSync(out));
  };
  test.beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "singit-unit-"));
  });
  test.afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const rejects = async (p: Promise<unknown>, status: number, message: RegExp) => {
    const e = await p.then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(status);
    expect((e as ApiError).message).toMatch(message);
  };

  test("이름·크기·MIME: 빈 파일, 30MB 초과(413), 허용하지 않는 확장자, 확장자와 다른 MIME을 거부", async () => {
    expect(() => checkFileMeta("a.mp3", 0, "audio/mpeg")).toThrow(/빈 파일/);
    try {
      checkFileMeta("a.mp3", 30 * 1024 * 1024 + 1, "audio/mpeg");
      throw new Error("통과하면 안 됨");
    } catch (e) {
      expect((e as ApiError).status).toBe(413);
    }
    for (const name of ["a.exe", "a.mp3.exe", "noext", "a.html", "a.mp4"]) expect(() => checkFileMeta(name, 10, "")).toThrow(/음원만/);
    expect(() => checkFileMeta("a.mp3", 10, "text/html")).toThrow(/맞지 않아요/);
    expect(checkFileMeta("A.MP3", 10, "application/octet-stream")).toBe("mp3");
  });

  test("실제 음원은 통과하고 길이를 잰다", async () => {
    const info = await verifyAudio("tone.mp3", "audio/mpeg", tone);
    expect(info.kind).toBe("mp3");
    expect(info.mime).toBe("audio/mpeg");
    expect(info.durationMs).toBeGreaterThan(13_000);
    const wav = make("ok.wav", ["-f", "lavfi", "-i", "sine=frequency=440:duration=2"]);
    expect((await verifyAudio("ok.wav", "audio/wav", wav)).kind).toBe("wav");
  });

  test("확장자만 바꾼 파일, 다른 형식, 영상, 너무 짧은 음원을 거부한다", async () => {
    await rejects(verifyAudio("fake.mp3", "audio/mpeg", new TextEncoder().encode("<html><script>alert(1)</script></html>")), 400, /음원 형식이 아니에요/);
    const wav = make("x.wav", ["-f", "lavfi", "-i", "sine=frequency=440:duration=2"]);
    await rejects(verifyAudio("renamed.mp3", "audio/mpeg", wav), 400, /확장자가 맞지 않아요/);
    const mp4 = make("v.mp4", ["-f", "lavfi", "-i", "testsrc=duration=2:size=64x64:rate=5", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-c:v", "mpeg4", "-c:a", "aac"]);
    await rejects(verifyAudio("video.m4a", "audio/mp4", mp4), 400, /영상이 포함된|맞지 않아요/);
    const short = make("s.mp3", ["-f", "lavfi", "-i", "sine=duration=0.3", "-c:a", "libmp3lame"]);
    await rejects(verifyAudio("short.mp3", "audio/mpeg", short), 400, /1초 이상/);
    // 앞부분만 음원이고 뒤가 잘린 파일도 ffprobe가 읽을 수 있는 범위에서만 통과(쓰레기 바이트만 있는 파일은 거부)
    const junk = new Uint8Array(4096).fill(0x41);
    junk.set([0x49, 0x44, 0x33]); // "ID3"로 시작하는 가짜 파일
    await rejects(verifyAudio("junk.mp3", "audio/mpeg", junk), 400, /읽을 수 없어요|오디오 트랙|1초 이상|형식이 아니에요/);
  });
});

test.describe("저장 경로", () => {
  test("저장 키는 서버가 만든 형식만 허용하고 저장소 밖으로 나가지 못한다", () => {
    const key = newStorageKey("original", "mp3");
    expect(key).toMatch(/^audio\/[0-9a-f]{2}\/[0-9a-f-]{36}\.mp3$/);
    expect(resolveKey(key)).toContain(path.join("var", "uploads"));
    for (const bad of ["../etc/passwd", "audio/../../x.mp3", "/abs/x.mp3", "audio/ab/../../../x.mp3", "audio\\ab\\x.mp3", "audio/ab/x.mp3\0.txt"]) {
      expect(() => resolveKey(bad)).toThrow();
    }
  });
});

test.describe("SNS 주소: 같은 영상 판단 키와 거부 규칙", () => {
  test("youtu.be와 watch?v=, shorts는 같은 영상 키를 가진다", () => {
    const keys = ["https://youtu.be/AbCdEfGhIj1", "https://www.youtube.com/watch?v=AbCdEfGhIj1&si=x", "https://m.youtube.com/shorts/AbCdEfGhIj1"].map((u) => {
      const r = validateSnsUrl(u);
      expect(r.ok, u).toBe(true);
      return r.ok ? r.videoKey : "";
    });
    expect(new Set(keys).size).toBe(1);
  });

  test("http, 허용하지 않은 호스트, IP·내부 주소, 사용자 정보가 든 주소, 채널 주소를 거부한다", () => {
    for (const u of [
      "http://youtu.be/AbCdEfGhIj1",
      "https://evil.example.com/watch?v=AbCdEfGhIj1",
      "https://169.254.169.254/latest/meta-data",
      "https://127.0.0.1/watch?v=AbCdEfGhIj1",
      "https://localhost/watch?v=AbCdEfGhIj1",
      "https://user:pw@www.youtube.com/watch?v=AbCdEfGhIj1",
      "https://www.youtube.com.evil.com/watch?v=AbCdEfGhIj1",
      "https://www.youtube.com/@AuditChannel",
      "javascript:alert(1)",
    ]) {
      expect(validateSnsUrl(u).ok, u).toBe(false);
    }
  });
});
