import { api } from "@/server/http";
import { listChallenges } from "@/server/services/admin";

export const GET = api({ auth: "admin" }, async () => listChallenges());
