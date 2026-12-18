/** DB 행 → API 응답(src/lib/types.ts). 화면은 이 형태만 안다. */
import type { AuditLog, Challenge as DbChallenge, Cover as DbCover, Notification, Report as DbReport, Song as DbSong } from "@/generated/prisma/client";
import type { Challenge, Cover, Genre, Notice, Report, RightsLogEntry, RightsStatus, Song, VoiceType } from "@/lib/types";

export const REPORT_REASON_LABEL = { rights: "권리 침해", inappropriate: "부적절한 콘텐츠", spam: "스팸", other: "기타" } as const;
export type ReportReasonKey = keyof typeof REPORT_REASON_LABEL;
export const REPORT_REASON_KEY: Record<Report["reason"], ReportReasonKey> = {
  "권리 침해": "rights",
  "부적절한 콘텐츠": "inappropriate",
  스팸: "spam",
  기타: "other",
};

export const mediaUrl = (id: string | null | undefined) => (id ? `/api/media/${id}` : null);

const iso = (d: Date) => d.toISOString();

export function rightsLogFrom(logs: AuditLog[]): RightsLogEntry[] {
  return logs
    .filter((l) => l.action.startsWith("rights."))
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((l) => ({
      at: iso(l.at),
      actor: l.actorLabel,
      from: (l.fromState as RightsStatus | null) ?? null,
      to: (l.toState as RightsStatus) ?? "pending",
      reason: l.reason,
    }));
}

export function toSong(s: DbSong, opts: { rightsLogs?: AuditLog[]; privileged?: boolean; sanctions?: { adminHidden: boolean; openTakedowns: number } } = {}): Song {
  return {
    id: s.id,
    number: s.number,
    title: s.title,
    creatorId: s.creatorId,
    genre: s.genre as Genre,
    voice: s.voice as VoiceType,
    bpm: s.bpm,
    lyricLine: s.lyricLine,
    lyrics: s.lyrics,
    audioUrl: mediaUrl(s.audioId),
    mrUrl: mediaUrl(s.mrId),
    coverPolicy: s.coverPolicy,
    rightsStatus: s.rightsStatus,
    moderationStatus: s.moderationStatus === "taken_down" ? "taken-down" : "active",
    rightsLog: rightsLogFrom(opts.rightsLogs ?? []),
    rights: {
      origin: s.origin,
      ...(s.aiTool ? { aiTool: s.aiTool } : {}),
      ...(s.aiPlan ? { aiPlan: s.aiPlan } : {}),
      licenseNote: s.licenseNote,
      coverTerms: s.coverTerms,
    },
    integrity: { sha256: s.sha256, registeredAt: iso(s.registeredAt), clock: s.clock === "demo_fixture" ? "demo-fixture" : "server" },
    createdAt: iso(s.createdAt),
    ...(opts.privileged ? { duplicateWarning: !!s.duplicateOfId, mrLocked: !!s.mrLockedAt } : {}),
    ...(opts.privileged && opts.sanctions ? { sanctions: opts.sanctions } : {}),
  };
}

export function toCover(c: DbCover, opts: { privileged?: boolean } = {}): Cover {
  return {
    id: c.id,
    songId: c.songId,
    singerId: c.singerId,
    url: c.url,
    platform: c.platform,
    status: c.status,
    note: c.note,
    createdAt: iso(c.createdAt),
    ...(c.challengeId ? { challengeId: c.challengeId } : {}),
    source: c.isDemo ? "fixture" : "user",
    ...(opts.privileged
      ? {
          record: {
            adminRemoved: c.adminRemoved,
            consent: c.consent === "agreed" ? ("agreed" as const) : ("legacy-unknown" as const),
            consentAt: c.consentAt ? iso(c.consentAt) : null,
            consentTerms: c.consentTerms,
          },
        }
      : {}),
  };
}

export function toChallenge(c: DbChallenge, selectedCoverIds: string[]): Challenge {
  return {
    id: c.id,
    songId: c.songId,
    ownerId: c.ownerId,
    title: c.title,
    description: c.description,
    rewardOffer: c.rewardOffer,
    deadline: iso(c.deadline),
    status: c.status,
    selectedCoverIds,
    rewardConfirmedByParties: c.rewardConfirmedByParties,
  };
}

export function toReport(r: DbReport, logs: AuditLog[]): Report {
  return {
    id: r.id,
    target: { type: r.targetType, id: (r.targetType === "song" ? r.songId : r.coverId) ?? "" },
    reason: REPORT_REASON_LABEL[r.reason],
    detail: r.detail,
    status: r.status === "taken_down" ? "taken-down" : r.status,
    origin: r.origin,
    appealText: r.appealText,
    createdAt: iso(r.createdAt),
    log: logs
      .filter((l) => l.targetType === "report" && l.targetId === r.id)
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map((l) => ({ at: iso(l.at), actor: l.actorLabel, action: l.reason || l.action })),
  };
}

export function toNotice(n: Notification): Notice {
  return {
    id: n.id,
    kind: n.kind,
    text: n.text,
    href: n.href,
    createdAt: iso(n.createdAt),
    read: !!n.readAt,
  };
}
