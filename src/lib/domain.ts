import type { Challenge, ChallengeStatus, Cover, RightsStatus, Song } from "./types";

/* ---------- 목소리 N ----------
 * 정의(제안, 승인 필요): 해당 곡의 커버 중 status === "valid"인 커버 수.
 * 신고 검토 중(reported)·게시중단(removed) 커버는 제외한다.
 */
export function voiceCount(songId: string, covers: Cover[]): number {
  return covers.filter((c) => c.songId === songId && c.status === "valid").length;
}

export type CoverState = "waiting-first" | "recruiting" | "closed";

export function coverState(song: Song, covers: Cover[]): CoverState {
  if (song.coverPolicy === "closed") return "closed";
  return voiceCount(song.id, covers) === 0 ? "waiting-first" : "recruiting";
}

export function coverStateLabel(state: CoverState, voices: number): string {
  switch (state) {
    case "waiting-first":
      return "첫 목소리를 기다려요";
    case "recruiting":
      return `커버 모집 중, 목소리 ${voices}`;
    case "closed":
      return `모집 마감, 목소리 ${voices}`;
  }
}

/** 공개 조건: 권리 확인됨 + 게시중단되지 않음. 홈·탐색·프로필·상세·참여·재생이 모두 이 함수를 쓴다. */
export function isPublic(song: Song): boolean {
  return song.rightsStatus === "confirmed" && song.moderationStatus !== "taken-down" && !song.unavailable;
}

export type HiddenReason = "taken-down" | "rights-pending" | "rights-rejected";

/** 비공개 사유. 공개 곡이면 null */
export function hiddenReason(song: Song): HiddenReason | null {
  if (song.moderationStatus === "taken-down") return "taken-down";
  if (song.rightsStatus === "pending") return "rights-pending";
  if (song.rightsStatus === "rejected") return "rights-rejected";
  return null;
}

export const HIDDEN_REASON_LABEL: Record<HiddenReason, string> = {
  "taken-down": "신고 처리 결과 게시중단된 곡이에요.",
  "rights-pending": "권리 확인이 끝나지 않아 아직 공개되지 않은 곡이에요.",
  "rights-rejected": "권리 정보 보완을 요청받아 공개되지 않은 곡이에요.",
};

export const RIGHTS_STATUS_LABEL: Record<RightsStatus, string> = {
  pending: "권리 확인 대기",
  rejected: "보완 요청됨",
  confirmed: "확인 완료",
};

/* ---------- 홈 선곡 필터 ---------- */
export type FilterKey = "all" | "recruiting" | "waiting-first" | `genre:${string}`;

export function filterSongs(list: Song[], covers: Cover[], key: FilterKey): Song[] {
  const pub = list.filter(isPublic);
  if (key === "all") return pub;
  if (key === "recruiting") return pub.filter((s) => s.coverPolicy === "open");
  if (key === "waiting-first") return pub.filter((s) => coverState(s, covers) === "waiting-first");
  const genre = key.slice("genre:".length);
  return pub.filter((s) => s.genre === genre);
}

export function filterHeading(key: FilterKey): string {
  if (key === "all") return "전체 곡";
  if (key === "recruiting") return "커버를 모집하고 있어요";
  if (key === "waiting-first") return "첫 커버를 기다려요";
  return `${key.slice("genre:".length)} 곡`;
}

/* ---------- 챌린지 상태 전이 ----------
 * draft → open | cancelled
 * open → closed | cancelled
 * closed → selected | cancelled
 * selected, cancelled: 종료 상태
 * 모든 전이는 챌린지 소유자(창작자)만 가능.
 */
export const CHALLENGE_TRANSITIONS: Record<ChallengeStatus, ChallengeStatus[]> = {
  draft: ["open", "cancelled"],
  open: ["closed", "cancelled"],
  closed: ["selected", "cancelled"],
  selected: [],
  cancelled: [],
};

export const CHALLENGE_STATUS_LABEL: Record<ChallengeStatus, string> = {
  draft: "작성 중",
  open: "참여 받는 중",
  closed: "마감, 선정 대기",
  selected: "선정 완료",
  cancelled: "취소됨",
};

export type TransitionResult = { ok: true; next: Challenge } | { ok: false; error: string };

/* ---------- 마감 시각 ----------
 * 규칙: 화면에서 고른 날짜(YYYY-MM-DD)의 한국시간 23:59:59가 마감 시각이다. 저장은 UTC ISO.
 * 마감 시각이 지나면 상태 문자열이 'open'이어도 새 참여를 받지 않는다(서버는 읽기·쓰기 때 마감된 챌린지를 closed로 바꾸고 감사 로그를 남긴다).
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export type DeadlineParse = { ok: true; iso: string } | { ok: false; error: string };

export function kstDateToDeadline(date: string): DeadlineParse {
  const v = date.trim();
  if (!v) return { ok: false, error: "마감일을 고르세요." };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return { ok: false, error: "마감일 형식이 올바르지 않아요. 달력에서 날짜를 다시 골라 주세요." };
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d, 23, 59, 59) - KST_OFFSET_MS;
  const check = new Date(utc + KST_OFFSET_MS);
  if (Number.isNaN(utc) || check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return { ok: false, error: "없는 날짜예요. 달력에서 날짜를 다시 골라 주세요." };
  }
  return { ok: true, iso: new Date(utc).toISOString() };
}

/** UTC ISO → 한국시간 날짜 문자열(YYYY-MM-DD). date input 초기값용 */
export function deadlineToKstDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isPastDeadline(ch: Pick<Challenge, "deadline">, now: number): boolean {
  const t = Date.parse(ch.deadline);
  return Number.isNaN(t) || now > t;
}

/** 새 참여를 받을 수 있는지: 상태와 마감 시각을 함께 본다 */
export function isAcceptingEntries(ch: Challenge, now: number): boolean {
  return ch.status === "open" && !isPastDeadline(ch, now);
}

export type EntryCheck = { ok: true; challenge: Challenge } | { ok: false; error: string };

/** 커버 제출 시 챌린지 참여 검증. 진입 링크의 ID와 제출 직전 재검사에 같이 쓴다. */
export function checkChallengeEntry(challenges: Challenge[], challengeId: string, songId: string, now: number): EntryCheck {
  const ch = challenges.find((c) => c.id === challengeId);
  if (!ch || ch.status === "draft") return { ok: false, error: "찾을 수 없는 챌린지예요." };
  if (ch.songId !== songId) return { ok: false, error: `'${ch.title}'은(는) 이 곡의 챌린지가 아니에요.` };
  if (ch.status === "cancelled") return { ok: false, error: `'${ch.title}'은(는) 취소된 챌린지예요.` };
  if (ch.status !== "open") return { ok: false, error: `'${ch.title}'은(는) 참여를 마감했어요.` };
  if (isPastDeadline(ch, now)) return { ok: false, error: `'${ch.title}'은(는) 마감 시각(${formatKstDateTime(ch.deadline)})이 지나 참여를 받지 않아요.` };
  return { ok: true, challenge: ch };
}

export function transitionChallenge(
  ch: Challenge,
  to: ChallengeStatus,
  actorId: string,
  opts: { selectedCoverIds?: string[]; validCoverIds?: string[]; now?: number } = {},
): TransitionResult {
  if (ch.ownerId !== actorId) return { ok: false, error: "챌린지를 만든 창작자만 상태를 바꿀 수 있어요." };
  if (!CHALLENGE_TRANSITIONS[ch.status].includes(to)) {
    return { ok: false, error: `'${CHALLENGE_STATUS_LABEL[ch.status]}' 상태에서는 '${CHALLENGE_STATUS_LABEL[to]}'(으)로 바꿀 수 없어요.` };
  }
  if (to === "open" && isPastDeadline(ch, opts.now ?? Date.now())) {
    return { ok: false, error: "마감일이 이미 지났어요. 마감일을 앞으로의 날짜로 고친 뒤 공개하세요." };
  }
  if (to === "selected") {
    const picked = opts.selectedCoverIds ?? [];
    if (picked.length === 0) return { ok: false, error: "선정할 참여작을 하나 이상 고르세요." };
    const valid = new Set(opts.validCoverIds ?? []);
    if (picked.some((id) => !valid.has(id))) return { ok: false, error: "이 챌린지의 유효한 참여작만 선정할 수 있어요." };
    return { ok: true, next: { ...ch, status: to, selectedCoverIds: picked } };
  }
  return { ok: true, next: { ...ch, status: to } };
}

export type EditableField = "title" | "description" | "rewardOffer" | "deadline";

/** 수정 가능 여부: 작성 중에는 전체, 참여 받는 중에는 설명·마감 연장만 */
export function editableFields(status: ChallengeStatus): EditableField[] {
  if (status === "draft") return ["title", "description", "rewardOffer", "deadline"];
  if (status === "open") return ["description", "deadline"];
  return [];
}

export interface ChallengeEdit {
  title?: string;
  description?: string;
  rewardOffer?: string;
  /** YYYY-MM-DD (한국시간 날짜) */
  deadlineDate?: string;
}

export type EditResult = { ok: true; next: Challenge } | { ok: false; errors: Partial<Record<EditableField | "form", string>> };

/** 챌린지 수정 규칙. 화면은 허용 필드만 보여 주지만, 상태 로직도 같은 규칙으로 다시 막는다. */
export function applyChallengeEdit(ch: Challenge, edit: ChallengeEdit, actorId: string, now: number): EditResult {
  if (ch.ownerId !== actorId) return { ok: false, errors: { form: "챌린지를 만든 창작자만 수정할 수 있어요." } };
  const allowed = new Set(editableFields(ch.status));
  if (allowed.size === 0) return { ok: false, errors: { form: `'${CHALLENGE_STATUS_LABEL[ch.status]}' 상태에서는 수정할 수 없어요.` } };
  const errors: Partial<Record<EditableField | "form", string>> = {};
  const next: Challenge = { ...ch };

  const changed = (field: EditableField, value: string | undefined, current: string) => value !== undefined && value !== current;
  const currentDate = deadlineToKstDate(ch.deadline);
  for (const [field, value, current] of [
    ["title", edit.title?.trim(), ch.title],
    ["description", edit.description?.trim(), ch.description],
    ["rewardOffer", edit.rewardOffer?.trim(), ch.rewardOffer ?? ""],
    ["deadline", edit.deadlineDate, currentDate],
  ] as const) {
    if (changed(field, value, current) && !allowed.has(field)) errors[field] = "참여를 받기 시작한 뒤에는 바꿀 수 없어요.";
  }

  if (allowed.has("title") && edit.title !== undefined) {
    const t = edit.title.trim();
    if (!t) errors.title = "챌린지 제목을 입력하세요.";
    else next.title = t.slice(0, 60);
  }
  if (edit.description !== undefined && allowed.has("description")) next.description = edit.description.trim().slice(0, 2000);
  if (allowed.has("rewardOffer") && edit.rewardOffer !== undefined) {
    const r = edit.rewardOffer.trim();
    next.rewardOffer = r ? r.slice(0, 200) : null;
  }
  if (allowed.has("deadline") && edit.deadlineDate !== undefined && !errors.deadline) {
    const d = kstDateToDeadline(edit.deadlineDate);
    // ISO 문자열은 같은 시각도 표기가 다를 수 있으므로(…59Z / …59.000Z) 반드시 숫자 시각으로 비교한다 (재검수 R02)
    const newAt = d.ok ? Date.parse(d.iso) : NaN;
    const curAt = Date.parse(ch.deadline);
    if (!d.ok) errors.deadline = d.error;
    else if (newAt === curAt) {
      // 마감을 바꾸지 않았다: 저장값을 그대로 두고 날짜 규칙을 다시 적용하지 않는다(다른 필드만 고치는 경우)
    } else if (newAt < now) errors.deadline = "마감일은 오늘 이후여야 해요.";
    else if (ch.status === "open" && !(newAt > curAt)) errors.deadline = "참여 받는 중에는 마감일을 앞당길 수 없어요. 연장만 가능해요.";
    else next.deadline = d.iso;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, next };
}

/* ---------- SNS URL 검증 ----------
 * HTTPS + 허용 호스트만. 서버는 이 URL로 요청을 보내지 않는다(SSRF 차단).
 */
const SNS_HOSTS: Record<string, Cover["platform"]> = {
  "youtube.com": "youtube",
  "www.youtube.com": "youtube",
  "m.youtube.com": "youtube",
  "youtu.be": "youtube",
  "instagram.com": "instagram",
  "www.instagram.com": "instagram",
  "tiktok.com": "tiktok",
  "www.tiktok.com": "tiktok",
  "vm.tiktok.com": "tiktok",
};

export const SNS_ALLOWED_LABEL = "YouTube, Instagram, TikTok";

/** normalized: 화면에 보여 줄 표준 주소. videoKey: 같은 영상인지 판단하는 키(youtu.be와 watch?v=가 같은 영상이면 같은 키) */
export type SnsCheck = { ok: true; platform: Cover["platform"]; normalized: string; videoKey: string } | { ok: false; error: string };

export function validateSnsUrl(raw: string): SnsCheck {
  const input = raw.trim();
  if (!input) return { ok: false, error: "영상 주소를 입력하세요." };
  if (input.length > 500) return { ok: false, error: "주소가 너무 길어요. 영상 공유 버튼으로 복사한 주소를 넣어 주세요." };
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    return { ok: false, error: "주소 형식이 올바르지 않아요. https://로 시작하는 전체 주소를 넣어 주세요." };
  }
  if (u.protocol !== "https:") return { ok: false, error: "https://로 시작하는 주소만 등록할 수 있어요." };
  if (u.username || u.password) return { ok: false, error: "계정 정보가 포함된 주소는 등록할 수 없어요." };
  if (u.port) return { ok: false, error: "포트 번호가 포함된 주소는 등록할 수 없어요." };
  const host = u.hostname.toLowerCase();
  const platform = SNS_HOSTS[host];
  if (!platform) return { ok: false, error: `${SNS_ALLOWED_LABEL} 영상 주소만 등록할 수 있어요.` };
  const normalized = singleVideoUrl(platform, host, u);
  if (!normalized) return { ok: false, error: NOT_SINGLE_VIDEO };
  return { ok: true, platform, normalized, videoKey: videoKeyOf(platform, normalized) };
}

/** 표준 주소 → 영상 식별 키. YouTube는 watch·youtu.be·shorts가 모두 같은 영상 ID를 쓴다. */
function videoKeyOf(platform: Cover["platform"], normalized: string): string {
  const u = new URL(normalized);
  const parts = u.pathname.split("/").filter(Boolean);
  if (platform === "youtube") return `youtube:${u.searchParams.get("v") ?? parts[parts.length - 1]}`;
  if (platform === "instagram") return `instagram:${parts[1]}`;
  if (u.hostname === "vm.tiktok.com") return `tiktok-short:${parts[0]}`;
  return `tiktok:${parts[2]}`;
}

const NOT_SINGLE_VIDEO = "채널·프로필·재생목록·검색 주소가 아니라 영상 하나의 주소를 넣어 주세요. 영상의 공유 버튼으로 복사한 주소면 돼요.";

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const IG_CODE = /^[A-Za-z0-9_-]{5,40}$/;
const TT_VIDEO_ID = /^\d{5,25}$/;
const TT_SHORT = /^[A-Za-z0-9]{5,20}$/;
const TT_USER = /^@[A-Za-z0-9._]{1,30}$/;

/**
 * 플랫폼별 "영상 하나" 주소 형식만 통과시키고 표준 형태로 바꾼다(추적 파라미터 제거).
 * 형식 검사일 뿐, 영상이 실제로 있는지·권리가 있는지는 확인하지 않는다(서버가 그 주소로 요청하지 않음).
 *   YouTube  : /watch?v=ID, youtu.be/ID, /shorts/ID (ID 11자)
 *   Instagram: /reel/CODE, /reels/CODE, /p/CODE, /tv/CODE
 *   TikTok   : /@user/video/숫자, vm.tiktok.com/CODE
 */
function singleVideoUrl(platform: Cover["platform"], host: string, u: URL): string | null {
  const parts = u.pathname.split("/").filter(Boolean);
  if (platform === "youtube") {
    if (host === "youtu.be") return parts.length === 1 && YT_ID.test(parts[0]) ? `https://youtu.be/${parts[0]}` : null;
    if (parts.length === 1 && parts[0] === "watch") {
      const v = u.searchParams.get("v") ?? "";
      return YT_ID.test(v) ? `https://www.youtube.com/watch?v=${v}` : null;
    }
    if (parts.length === 2 && parts[0] === "shorts" && YT_ID.test(parts[1])) return `https://www.youtube.com/shorts/${parts[1]}`;
    return null;
  }
  if (platform === "instagram") {
    if (parts.length === 2 && ["reel", "reels", "p", "tv"].includes(parts[0]) && IG_CODE.test(parts[1])) {
      return `https://www.instagram.com/${parts[0] === "reels" ? "reel" : parts[0]}/${parts[1]}/`;
    }
    return null;
  }
  if (host === "vm.tiktok.com") return parts.length === 1 && TT_SHORT.test(parts[0]) ? `https://vm.tiktok.com/${parts[0]}/` : null;
  if (parts.length === 3 && TT_USER.test(parts[0]) && parts[1] === "video" && TT_VIDEO_ID.test(parts[2])) {
    return `https://www.tiktok.com/${parts[0]}/video/${parts[2]}`;
  }
  return null;
}

/* ---------- 업로드 파일 검증 (브라우저 1차 확인. 서버가 같은 규칙과 ffprobe로 다시 검증) ---------- */
export const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
export const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.flac,.ogg,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/flac,audio/ogg";

const MIME_OK = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/mp4", "audio/x-m4a", "audio/flac", "audio/x-flac", "audio/ogg"]);

export type AudioKind = "mp3" | "wav" | "m4a" | "flac" | "ogg";

/** 매직바이트로 실제 형식 판별 */
export function sniffAudio(head: Uint8Array): AudioKind | null {
  const b = head;
  const at = (i: number, s: string) => s.split("").every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (b.length >= 3 && at(0, "ID3")) return "mp3";
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return "mp3";
  if (b.length >= 12 && at(0, "RIFF") && at(8, "WAVE")) return "wav";
  if (b.length >= 8 && at(4, "ftyp")) return "m4a";
  if (b.length >= 4 && at(0, "fLaC")) return "flac";
  if (b.length >= 4 && at(0, "OggS")) return "ogg";
  return null;
}

/** 경로 조작·제어문자 제거한 표시용 파일명. 저장 시에는 서버가 생성한 ID를 파일명으로 쓴다. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").replace(/^\.+/, "").trim();
  return cleaned.slice(0, 120) || "audio";
}

export type FileCheck = { ok: true; kind: AudioKind } | { ok: false; error: string };

export function validateAudioFile(meta: { name: string; size: number; type: string }, head: Uint8Array): FileCheck {
  if (meta.size === 0) return { ok: false, error: "빈 파일이에요. 다른 파일을 골라 주세요." };
  if (meta.size > MAX_AUDIO_BYTES) return { ok: false, error: "30MB 이하 파일만 올릴 수 있어요." };
  if (meta.type && !MIME_OK.has(meta.type)) return { ok: false, error: "MP3, WAV, M4A, FLAC, OGG 음원만 올릴 수 있어요." };
  const kind = sniffAudio(head);
  if (!kind) return { ok: false, error: "파일 내용이 음원 형식이 아니에요. 확장자만 바꾼 파일은 올릴 수 없어요." };
  return { ok: true, kind };
}

/* ---------- 표시 ---------- */
/** 등록시각의 출처 표시 */
export const CLOCK_LABEL: Record<"server" | "demo-fixture", string> = { server: "서버 UTC 기록", "demo-fixture": "시연 데이터 고정값" };

export function formatUtc(iso: string): string {
  return iso.replace("T", " ").replace(/\.\d+Z$|Z$/, " UTC");
}

/** 날짜 표시는 한국시간 기준 */
export function formatDate(iso: string): string {
  const d = new Date(Date.parse(iso) + KST_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return "날짜 없음";
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** 마감 시각 표시: 2027.01.31 23:59 (한국시간) */
export function formatKstDateTime(iso: string): string {
  const d = new Date(Date.parse(iso) + KST_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return "날짜 없음";
  return `${formatDate(iso)} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} (한국시간)`;
}

export const PLATFORM_LABEL: Record<Cover["platform"], string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
};
