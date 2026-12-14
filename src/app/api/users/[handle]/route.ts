import { api } from "@/server/http";
import { publicProfile } from "@/server/services/me";

export const GET = api<{ handle: string }>({}, async ({ params }) => publicProfile(params.handle));
