import { api } from "@/server/http";
import { getCatalog } from "@/server/services/songs";
import { shareNext } from "@/server/share-next";

/** 비로그인 응답은 모두 같으므로 동시에 온 요청끼리 조회와 JSON 변환을 나눠 쓴다(곡 1,000개·동시 50명 부하 검사, D-51) */
const publicCatalog = shareNext(async () => JSON.stringify({ ok: true, data: await getCatalog(null) }));

/** 화면 첫 로딩용 묶음: 공개 곡·커버·챌린지·사용자(+ 로그인 시 내 비공개 곡) */
export const GET = api({}, async ({ user }) =>
  user ? getCatalog(user) : new Response(await publicCatalog(), { headers: { "content-type": "application/json" } }),
);
