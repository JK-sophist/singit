import { createHash } from "node:crypto";
import { LEGAL, LEGAL_VERSION, type LegalKey } from "@/content/legal";

/** 가입할 때 남기는 동의 기록: 문서마다 버전과 문구 전체의 SHA-256 */
export const consentRows = () =>
  (Object.keys(LEGAL) as LegalKey[]).map((document) => ({ document, version: LEGAL_VERSION, sha256: createHash("sha256").update(JSON.stringify(LEGAL[document]), "utf8").digest("hex") }));
