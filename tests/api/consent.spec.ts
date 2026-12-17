import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { AGREE, client, newUser } from "../support/api";
import { dbQuery } from "../support/db";

test("두 동의가 모두 JSON true이고 지금 버전일 때만 가입되고, 문서별 버전·해시가 남는다(D-48)", async () => {
  const c = await client();
  const h = `c_${randomBytes(5).toString("hex")}`;
  const reg = (over: object) => c.ctx.post("/api/auth/register", { data: { email: `${h}@example.test`, password: "Long-enough-9x", handle: h, name: "동의", ...AGREE, ...over }, headers: { "x-csrf-token": c.csrf } });
  for (const [over, code] of [[{ agreeTerms: false }, 400], [{ agreePrivacy: undefined }, 400], [{ agreeTerms: "true" }, 400], [{ legalVersion: undefined }, 400], [{ legalVersion: "old" }, 409]] as const) {
    expect((await reg(over)).status(), JSON.stringify(over)).toBe(code);
  }
  expect(await dbQuery(`SELECT 1 FROM "User" WHERE handle = $1`, [h])).toEqual([]);
  const ok = await reg({});
  expect(ok.status()).toBe(201);
  const rows = await dbQuery<{ document: string; version: string; sha256: string }>(`SELECT document, version, sha256 FROM "Consent" WHERE "userId" = $1 ORDER BY document`, [(await ok.json()).data.user.id]);
  expect(rows.map((r) => r.document).sort()).toEqual(["privacy", "terms"]);
  for (const r of rows) {
    expect(r.version).toBe(AGREE.legalVersion);
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  }
});

test("탈퇴해도 동의 기록은 남는다", async () => {
  const u = await newUser("동의탈퇴");
  await u.api.post("/api/me/withdraw", { password: u.password, confirm: true });
  expect(await dbQuery(`SELECT 1 FROM "Consent" WHERE "userId" = $1`, [u.id])).toHaveLength(2);
});
