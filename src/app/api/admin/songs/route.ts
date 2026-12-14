import { api, parseWith, queryOf } from "@/server/http";
import { listSongs, songListSchema } from "@/server/services/admin";

export const GET = api({ auth: "admin" }, async ({ req }) => listSongs(parseWith(songListSchema, queryOf(req))));
