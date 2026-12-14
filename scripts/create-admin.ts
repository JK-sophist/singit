/**
 * 운영자 계정 만들기 / 기존 회원을 운영자로 올리기.
 *   bash scripts/admin.sh create --email ops@example.com --handle ops_kim --name 김운영
 *   bash scripts/admin.sh promote --email someone@example.com
 * 비밀번호는 명령줄 인자로 받지 않는다(셸 기록·프로세스 목록 노출 방지).
 * 환경변수 SINGIT_ADMIN_PASSWORD 또는 표준입력 한 줄로 받는다. 코드에 기본 비밀번호가 없다.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { createInterface } from "node:readline";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/server/password";
import { handleSchema, nameSchema } from "../src/server/users";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function readPassword(): Promise<string> {
  if (process.env.SINGIT_ADMIN_PASSWORD) return process.env.SINGIT_ADMIN_PASSWORD;
  if (process.stdin.isTTY) process.stderr.write("운영자 비밀번호(10자 이상, 화면에 표시되지 않음): ");
  const rl = createInterface({ input: process.stdin, terminal: false });
  const line = await new Promise<string>((resolve) => rl.once("line", resolve));
  rl.close();
  if (process.stdin.isTTY) process.stderr.write("\n");
  return line.trim();
}

async function main() {
  const cmd = process.argv[2];
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const email = (arg("email") ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("--email 이 필요합니다.");
    if (cmd === "promote") {
      const u = await db.user.update({ where: { email }, data: { role: "ADMIN" } });
      await db.session.deleteMany({ where: { userId: u.id } });
      await db.auditLog.create({ data: { actorLabel: "시스템(관리 명령)", actorRole: "system", action: "user.role", targetType: "user", targetId: u.id, fromState: "USER", toState: "ADMIN", reason: "scripts/admin.sh promote" } });
      console.log(`[admin] ${u.handle} 계정을 운영자로 바꿨습니다.`);
      return;
    }
    if (cmd !== "create") throw new Error("사용: create --email --handle --name | promote --email");
    const handle = handleSchema.parse(arg("handle") ?? "");
    const name = nameSchema.parse(arg("name") ?? "");
    const password = await readPassword();
    if (password.length < 12) throw new Error("운영자 비밀번호는 12자 이상이어야 합니다.");
    const u = await db.user.create({ data: { email, handle, name, role: "ADMIN", passwordHash: await hashPassword(password) } });
    await db.auditLog.create({ data: { actorLabel: "시스템(관리 명령)", actorRole: "system", action: "user.create-admin", targetType: "user", targetId: u.id, toState: "ADMIN", reason: "scripts/admin.sh create" } });
    console.log(`[admin] 운영자 계정 생성: ${u.handle}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(`[admin] 실패: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
