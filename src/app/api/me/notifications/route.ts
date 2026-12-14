import { api, readJson } from "@/server/http";
import { markRead, notices, readSchema } from "@/server/services/me";

export const GET = api({ auth: "user" }, async ({ user }) => notices(user));

/** 읽음 표시: { ids } 또는 { all: true } */
export const POST = api({ auth: "user" }, async ({ req, user }) => markRead(user, await readJson(req, readSchema)));
