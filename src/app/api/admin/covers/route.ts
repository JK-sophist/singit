import { z } from "zod";
import { api, parseWith, queryOf } from "@/server/http";
import { listCovers } from "@/server/services/admin";

export const GET = api({ auth: "admin" }, async ({ req }) => {
  const { status } = parseWith(z.object({ status: z.enum(["valid", "reported", "removed"]).optional() }), queryOf(req));
  return listCovers(status);
});
