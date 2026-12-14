import { api } from "@/server/http";
import { getCatalog } from "@/server/services/songs";

/** 화면 첫 로딩용 묶음: 공개 곡·커버·챌린지·사용자(+ 로그인 시 내 비공개 곡) */
export const GET = api({}, async ({ user }) => getCatalog(user));
