/**
 * 백업에서 복구한 DB에서, 백업 뒤에 탈퇴한 회원을 다시 탈퇴 처리한다. 표준입력: 회원 ID 한 줄에 하나.
 * pilot.sh up이 서비스를 열기 전에 자동으로 실행한다. 이미 탈퇴했거나 백업에 없는 ID는 건너뛴다.
 */
import { readFileSync } from "node:fs";
import { db } from "../src/server/db";
import { withdrawUser } from "../src/server/services/account";

async function main() {
  const ids = readFileSync(0, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
  if (ids.some((i) => !/^[A-Za-z0-9_-]{1,40}$/.test(i))) throw new Error("탈퇴 목록 형식이 올바르지 않습니다.");
  let done = 0;
  for (const u of await db().user.findMany({ where: { id: { in: ids }, status: { not: "WITHDRAWN" } } })) {
    await withdrawUser({ ...u, sessionId: "" }, "백업 복구 뒤 탈퇴 재처리");
    done++;
  }
  console.log(`[withdraw] 탈퇴 목록 ${ids.length}명 중 ${done}명을 다시 처리했습니다.`);
}
main()
  .catch((e) => {
    console.error(`[withdraw] 실패: ${e instanceof Error ? e.message : "알 수 없는 오류"}`);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
