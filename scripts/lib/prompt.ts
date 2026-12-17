import { createInterface } from "node:readline/promises";

/** 화면에 되비치지 않는 비밀값 입력. 터미널이 아니면 표준입력 첫 줄을 읽는다. 명령줄 인자로는 받지 않는다(셸 기록·프로세스 목록 노출 방지) */
export async function readSecret(label: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, terminal: false });
    const line = await new Promise<string>((resolve) => {
      rl.once("line", resolve);
      rl.once("close", () => resolve(""));
    });
    rl.close();
    return line.trim();
  }
  process.stderr.write(`${label} (입력이 화면에 표시되지 않음): `);
  process.stdin.setRawMode(true);
  return new Promise<string>((resolve, reject) => {
    let buf = "";
    const done = () => {
      process.stdin.off("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stderr.write("\n");
    };
    const onData = (chunk: Buffer) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          done();
          return resolve(buf);
        }
        if (ch === "\u0003") {
          done();
          return reject(new Error("취소했습니다."));
        }
        if (ch === "\u007f" || ch === "\b") buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    process.stdin.on("data", onData);
    process.stdin.resume();
  });
}

export async function ask(label: string, current = ""): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await rl.question(`${label}${current ? ` [${current}]` : ""}: `)).trim() || current;
  } finally {
    rl.close();
  }
}
