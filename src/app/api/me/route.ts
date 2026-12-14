import { api } from "@/server/http";
import { dashboard } from "@/server/services/me";

/** 내 곡(비공개 포함)·내 커버·내 챌린지·알림·TEST 증명·내 게시물 처리 결과 */
export const GET = api({ auth: "user" }, async ({ user }) => dashboard(user));
