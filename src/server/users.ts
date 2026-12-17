/** 사용자 표시 형태와 계정 서비스 */
import { z } from "zod";
import type { User } from "@/generated/prisma/client";
import { db } from "./db";
import { badRequest, conflict, unauthorized, ApiError } from "./errors";
import { LEGAL_VERSION } from "@/content/legal";
import { consentRows } from "./legal";
import { burnPasswordTime, hashPassword, verifyPassword } from "./password";

/** 다른 사람에게 보여도 되는 정보만 */
export function publicUser(u: Pick<User, "id" | "handle" | "name" | "bio"> & { status?: User["status"] }) {
  return { id: u.id, handle: u.handle, name: u.name, bio: u.bio, ...(u.status === "WITHDRAWN" ? { withdrawn: true } : {}) };
}

export function selfUser(u: Pick<User, "id" | "handle" | "name" | "bio" | "email" | "role" | "isDemo">) {
  return { ...publicUser(u), email: u.email, role: u.role, isDemo: u.isDemo };
}

export const emailSchema = z.string().trim().toLowerCase().max(254, "이메일이 너무 길어요.").email("이메일 형식을 확인해 주세요.");
export const passwordSchema = z
  .string()
  .min(10, "비밀번호는 10자 이상이어야 해요.")
  .max(128, "비밀번호는 128자 이하여야 해요.");
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, "아이디는 영문 소문자·숫자·밑줄 3~20자예요.");
export const nameSchema = z
  .string()
  .trim()
  .min(1, "이름을 입력해 주세요.")
  .max(20, "이름은 20자 이하로 써 주세요.")
  .refine((s) => !/[<>\u0000-\u001f]/.test(s), "이름에 쓸 수 없는 문자가 있어요.");

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  handle: handleSchema,
  name: nameSchema,
  /** JSON boolean true만 인정한다. 화면에 보여 준 버전과 지금 버전이 같아야 한다(D-48) */
  agreeTerms: z.literal(true, { message: "이용약관에 동의해야 가입할 수 있어요." }),
  agreePrivacy: z.literal(true, { message: "개인정보 수집·이용에 동의해야 가입할 수 있어요." }),
  legalVersion: z.string().max(40),
});
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "비밀번호를 입력해 주세요.").max(128) });
export const profileSchema = z.object({
  name: nameSchema.optional(),
  bio: z.string().trim().max(200, "소개는 200자 이하로 써 주세요.").optional(),
});

export function assertPasswordAllowed(password: string, who: { handle: string; email: string }) {
  const lower = password.toLowerCase();
  if (lower.includes(who.handle) || lower.includes(who.email.split("@")[0])) {
    throw badRequest("비밀번호에 아이디나 이메일을 넣지 마세요.", { password: "비밀번호에 아이디나 이메일을 넣지 마세요." });
  }
}

export async function registerUser(input: z.infer<typeof registerSchema>): Promise<User> {
  if (input.legalVersion !== LEGAL_VERSION) throw new ApiError(409, "LEGAL_CHANGED", "약관이 바뀌었어요. 화면을 새로고침해 새 내용을 확인한 뒤 다시 동의해 주세요.");
  assertPasswordAllowed(input.password, input);
  const exists = await db().user.findFirst({ where: { OR: [{ email: input.email }, { handle: input.handle }] }, select: { email: true, handle: true } });
  if (exists?.handle === input.handle) throw conflict("이미 쓰고 있는 아이디예요.", { handle: "이미 쓰고 있는 아이디예요." });
  // 이메일 중복은 일반 메시지로(가입 여부 노출 최소화)
  if (exists) throw conflict("이 이메일로는 가입할 수 없어요.", { email: "이 이메일로는 가입할 수 없어요." });
  const passwordHash = await hashPassword(input.password);
  try {
    return await db().user.create({ data: { email: input.email, handle: input.handle, name: input.name, passwordHash, consents: { create: consentRows() } } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw conflict("이미 쓰고 있는 아이디나 이메일이에요.");
    throw e;
  }
}

export async function authenticate(emailIn: string, passwordIn: string): Promise<User> {
  const u = await db().user.findUnique({ where: { email: emailIn } });
  if (!u || !u.passwordHash) {
    await burnPasswordTime(passwordIn);
    throw unauthorized("이메일 또는 비밀번호가 맞지 않아요.");
  }
  const ok = await verifyPassword(passwordIn, u.passwordHash);
  if (!ok) throw unauthorized("이메일 또는 비밀번호가 맞지 않아요.");
  if (u.status !== "ACTIVE") throw new ApiError(403, "SUSPENDED", "이용이 정지된 계정이에요. 운영자에게 문의해 주세요.");
  return u;
}
