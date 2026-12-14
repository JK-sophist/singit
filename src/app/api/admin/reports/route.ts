import { z } from "zod";
import { api, parseWith, queryOf } from "@/server/http";
import { listReports } from "@/server/services/admin";

export const GET = api({ auth: "admin" }, async ({ req }) => {
  const { status } = parseWith(
    z.object({ status: z.enum(["received", "reviewing", "taken-down", "dismissed", "appealed", "restored"]).optional() }),
    queryOf(req),
  );
  return listReports(status);
});
