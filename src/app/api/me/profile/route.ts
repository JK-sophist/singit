import { api, readJson } from "@/server/http";
import { updateProfile } from "@/server/services/me";
import { profileSchema } from "@/server/users";

export const PATCH = api({ auth: "user" }, async ({ req, user }) => updateProfile(user, await readJson(req, profileSchema)));
