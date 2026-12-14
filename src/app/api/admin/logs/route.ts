import { api, parseWith, queryOf } from "@/server/http";
import { listLogs, logQuerySchema } from "@/server/services/admin";

/** 감사 로그 조회(읽기 전용). 수정·삭제 API는 없다. */
export const GET = api({ auth: "admin" }, async ({ req }) => listLogs(parseWith(logQuerySchema, queryOf(req))));
