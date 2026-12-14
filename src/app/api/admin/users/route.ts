import { api, parseWith, queryOf } from "@/server/http";
import { listUsers, userListSchema } from "@/server/services/admin";

export const GET = api({ auth: "admin" }, async ({ req }) => listUsers(parseWith(userListSchema, queryOf(req))));
