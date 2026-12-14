// SINGIT 도메인 타입. Phase 1은 fixture, Phase 2부터 DB 스키마와 1:1로 맞춘다.

export type Genre = "트로트" | "발라드" | "인디" | "댄스" | "시티팝" | "R&B" | "힙합";

export const GENRES: Genre[] = ["발라드", "트로트", "인디", "댄스", "시티팝", "R&B", "힙합"];

/** 커버 허용 여부. 챌린지 상태와 별개다. */
export type CoverPolicy = "open" | "closed";

/** 원곡 권리 확인 상태. confirmed가 아니면 공개 목록에 노출하지 않는다. */
export type RightsStatus = "confirmed" | "pending" | "rejected";

/** 게시 상태. 권리 확인과 별개로 신고 처리 결과(게시중단)를 나타낸다. */
export type ModerationStatus = "active" | "taken-down";

/** 권리 처리 이력 (Phase 1: 이 브라우저의 시연 기록. 서버 감사 로그는 Phase 2) */
export interface RightsLogEntry {
  at: string;
  actor: string;
  from: RightsStatus | null;
  to: RightsStatus;
  reason: string;
}

export type VoiceType = "여성 목소리" | "남성 목소리" | "목소리 무관";

export interface User {
  id: string;
  handle: string;
  name: string;
  bio: string;
}

export interface Song {
  id: string;
  /** 노래방식 곡 번호 */
  number: number;
  title: string;
  creatorId: string;
  genre: Genre;
  voice: VoiceType;
  bpm: number;
  lyricLine: string;
  lyrics: string;
  /** 시연용 미리듣기 음원. 없으면 null */
  audioUrl: string | null;
  mrUrl: string | null;
  coverPolicy: CoverPolicy;
  rightsStatus: RightsStatus;
  moderationStatus: ModerationStatus;
  rightsLog: RightsLogEntry[];
  rights: {
    origin: "ai" | "original" | "licensed";
    aiTool?: string;
    aiPlan?: string;
    licenseNote: string;
    coverTerms: string;
  };
  integrity: {
    /** 원본 파일 SHA-256 */
    sha256: string;
    /** 등록시각(UTC ISO). Phase 2부터 서버 시각 */
    registeredAt: string;
    /** 시각의 출처: 시연 fixture의 고정값 | 이 브라우저에서 계산 | (Phase 2) 서버 */
    clock: "demo-fixture" | "browser";
  };
  createdAt: string;
}

export type CoverStatus = "valid" | "reported" | "removed";

export type SnsPlatform = "youtube" | "instagram" | "tiktok";

export interface Cover {
  id: string;
  songId: string;
  singerId: string;
  url: string;
  platform: SnsPlatform;
  status: CoverStatus;
  note: string;
  createdAt: string;
  challengeId?: string;
  /** fixture: 시연용 가상 주소(열지 않음) | user: 사용자가 입력하고 형식 검증을 통과한 주소 */
  source: "fixture" | "user";
}

export type ChallengeStatus = "draft" | "open" | "closed" | "selected" | "cancelled";

export interface Challenge {
  id: string;
  songId: string;
  ownerId: string;
  title: string;
  description: string;
  /** 창작자가 제안한 보상 설명. SINGIT은 수납/지급/보증하지 않는다. */
  rewardOffer: string | null;
  /** 마감 시각(UTC ISO). 화면에서 고른 날짜의 한국시간 23:59:59 */
  deadline: string;
  status: ChallengeStatus;
  selectedCoverIds: string[];
  /** 당사자 자율 확인 표시 (SINGIT 검증 아님) */
  rewardConfirmedByParties: boolean;
}

export interface Notice {
  id: string;
  kind: "cover" | "challenge" | "system";
  text: string;
  href: string;
  createdAt: string;
  read: boolean;
}

export interface Report {
  id: string;
  target: { type: "song" | "cover"; id: string };
  reason: "권리 침해" | "부적절한 콘텐츠" | "스팸" | "기타";
  detail: string;
  status: "received" | "reviewing" | "taken-down" | "dismissed";
  createdAt: string;
  log: { at: string; actor: string; action: string }[];
}

export interface ProofRecord {
  id: string;
  songId: string;
  kind: "basic" | "test-certificate";
  sha256: string;
  registeredAt: string;
  note: string;
}
