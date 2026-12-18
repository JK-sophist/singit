// SINGIT 도메인 타입 = API 응답 형태(DTO). DB 스키마(prisma/schema.prisma)에서 src/server/serialize.ts가 변환한다.

export type Genre = "트로트" | "발라드" | "인디" | "댄스" | "시티팝" | "R&B" | "힙합";

export const GENRES: Genre[] = ["발라드", "트로트", "인디", "댄스", "시티팝", "R&B", "힙합"];

/** 커버 허용 여부. 챌린지 상태와 별개다. */
export type CoverPolicy = "open" | "closed";

/** 원곡 권리 확인 상태. confirmed가 아니면 공개 목록에 노출하지 않는다. */
export type RightsStatus = "confirmed" | "pending" | "rejected";

/** 게시 상태. 권리 확인과 별개로 신고 처리 결과(게시중단)를 나타낸다. */
export type ModerationStatus = "active" | "taken-down";

/** 권리 처리 이력 (서버 감사 로그에서 만든다) */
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
  /** 탈퇴한 회원(이름은 "탈퇴한 회원", 프로필 없음) */
  withdrawn?: boolean;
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
  /** 미리듣기 음원 주소(/api/media/…, 접근 검사). 없으면 null */
  audioUrl: string | null;
  mrUrl: string | null;
  coverPolicy: CoverPolicy;
  rightsStatus: RightsStatus;
  moderationStatus: ModerationStatus;
  /** 화면 전용: 목록을 다시 받았을 때 사라진 곡(게시중단·비공개 전환). 서버는 보내지 않는다 */
  unavailable?: boolean;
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
    /** 등록시각(UTC ISO). 서버가 파일을 받은 시각(시연 데이터는 고정값) */
    registeredAt: string;
    /** 시각의 출처: 서버 UTC 시계 | 시연 데이터의 고정값 */
    clock: "server" | "demo-fixture";
  };
  createdAt: string;
  /** 같은 해시 파일이 먼저 등록돼 있음(내부 경고, 권리 판정 아님). 소유자·운영자에게만 내려간다 */
  duplicateWarning?: boolean;
  /** 소유자·운영자에게만: 한 번이라도 권리 확인돼 MR이 영구 고정됐는지(D-53). 권리 상태와 별개 */
  mrLocked?: boolean;
  /** 소유자·운영자에게만: 게시 제재 원인(검수 P2-01). 최종 상태 moderationStatus는 이 원인들의 합 */
  sanctions?: { adminHidden: boolean; openTakedowns: number };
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
  /** fixture: 시연 데이터의 가상 주소(열지 않음) | user: 사용자가 입력하고 서버 형식 검증을 통과한 주소 */
  source: "fixture" | "user";
  /** 가창자 본인·운영자에게만: 운영자 직접 내림 여부와 커버 조건 동의 기록(검수 P2-01·02) */
  record?: {
    adminRemoved: boolean;
    /** agreed: 등록 때 서버가 동의를 확인함 · legacy-unknown: 동의 기록 도입 전 데이터(동의 여부 모름) */
    consent: "agreed" | "legacy-unknown";
    consentAt: string | null;
    consentTerms: string | null;
  };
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
  kind: "cover" | "challenge" | "rights" | "report" | "system";
  text: string;
  href: string;
  createdAt: string;
  read: boolean;
}

export type ReportStatus = "received" | "reviewing" | "taken-down" | "dismissed" | "appealed" | "restored";

export interface Report {
  id: string;
  target: { type: "song" | "cover"; id: string };
  reason: "권리 침해" | "부적절한 콘텐츠" | "스팸" | "기타";
  detail: string;
  status: ReportStatus;
  /** user: 사용자 신고 | system: 동일 해시 경고 등 자동 생성 */
  origin: "user" | "system";
  /** 게시물 당사자의 소명 */
  appealText: string | null;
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

/** 로그인한 본인 정보 */
export interface Me extends User {
  email: string;
  role: "USER" | "ADMIN";
  isDemo: boolean;
}
