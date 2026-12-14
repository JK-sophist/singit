import { api } from "@/server/http";
import { overview } from "@/server/services/admin";

export const GET = api({ auth: "admin" }, async () => overview());
