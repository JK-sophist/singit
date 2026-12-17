/**
 * 부하 검사(https://localhost 리허설 서버 전용). npx tsx scripts/load-test.ts 8453 [동시 접속 50] [항목별 초 15]
 * 공개 화면·목록·검색·음원 일부 요청을 동시에 보내 초당 처리량, 지연 시간(중앙값·95%·최대), 오류 수를 출력한다. 오류가 있으면 종료코드 1.
 */
import https from "node:https";

const [port = "8453", conc = "50", secs = "15"] = process.argv.slice(2);
if (!/^\d+$/.test(port)) throw new Error("포트만 지정할 수 있습니다(localhost 전용).");
const agent = new https.Agent({ keepAlive: true, maxSockets: +conc, rejectUnauthorized: false });

function get(path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = https.get({ host: "localhost", port, path, agent, headers, timeout: 30_000 }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

async function run(name: string, path: string, want: number, headers: Record<string, string> = {}) {
  const ms: number[] = [];
  const bad: Record<string, number> = {};
  let bytes = 0;
  const start = performance.now();
  const end = start + +secs * 1000;
  await Promise.all(
    Array.from({ length: +conc }, async () => {
      while (performance.now() < end) {
        const t = performance.now();
        try {
          const r = await get(path, headers);
          if (r.status !== want) bad[r.status] = (bad[r.status] ?? 0) + 1;
          bytes = r.body.length;
        } catch (e) {
          const k = (e as Error).message;
          bad[k] = (bad[k] ?? 0) + 1;
        }
        ms.push(performance.now() - t);
      }
    }),
  );
  const took = (performance.now() - start) / 1000;
  ms.sort((a, b) => a - b);
  const p = (q: number) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * q))]);
  const errors = Object.values(bad).reduce((a, b) => a + b, 0);
  console.log(`${name.padEnd(8)} ${(ms.length / took).toFixed(0).padStart(5)}회/초  중앙값 ${p(0.5)}ms  95% ${p(0.95)}ms  최대 ${p(1)}ms  응답 ${(bytes / 1024).toFixed(0)}KB  오류 ${errors}${errors ? ` ${JSON.stringify(bad)}` : ""}`);
  return errors;
}

async function main() {
  const cat = JSON.parse((await get("/api/catalog")).body.toString()).data.songs as { id: string; audioUrl: string | null }[];
  const withAudio = cat.find((s) => s.audioUrl);
  console.log(`공개 곡 ${cat.length}개, 동시 접속 ${conc}, 항목별 ${secs}초`);
  let errors = await run("홈 화면", "/", 200);
  errors += await run("전체 목록", "/api/catalog", 200, { "accept-encoding": "gzip" });
  errors += await run("검색", `/api/songs?q=${encodeURIComponent("부하")}&limit=20`, 200);
  if (cat[0]) errors += await run("곡 상세", `/api/songs/${cat[0].id}`, 200);
  if (withAudio) errors += await run("음원 일부", withAudio.audioUrl!, 206, { range: "bytes=0-65535" });
  errors += await run("상태 확인", "/api/health", 200);
  agent.destroy();
  process.exitCode = errors ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
