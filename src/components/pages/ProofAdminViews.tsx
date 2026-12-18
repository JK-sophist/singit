"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api";
import { CHALLENGE_STATUS_LABEL, CLOCK_LABEL, formatDate, formatUtc, PLATFORM_LABEL, RIGHTS_STATUS_LABEL } from "@/lib/domain";
import { songById, useStore, userById } from "@/lib/store";
import { useRemote } from "@/lib/useRemote";
import type { Challenge, Cover, Report, ReportStatus, Song, User } from "@/lib/types";
import { NotFoundScreen } from "../NotFoundScreen";
import { BluePanel, DemoNote, EmptyState, LoadingScreen, LoginRequired, PageScreen, Paper, PaperTitle, StatusPill, Tabs } from "../ui";

const msgOf = (e: unknown) => (e instanceof ApiClientError ? e.message : "잠시 후 다시 시도해 주세요.");

/* ---------- 선택적 등록시점 증명 ---------- */
interface Proof {
  id: string;
  songId: string;
  sha256: string;
  registeredAt: string;
  createdAt: string;
}

export function ProofView() {
  const songs = useStore((s) => s.songs);
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const remote = useRemote<{ proofs: Proof[] }>(me ? "/api/me" : null);
  const mine = songs.filter((s) => !!me && s.creatorId === me.id && s.moderationStatus !== "taken-down");
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [issuedNow, setIssuedNow] = useState<Proof[]>([]);
  const songId = picked || mine[0]?.id || "";
  const song = songById(songs, songId);
  const proofs = [...issuedNow, ...(remote.data?.proofs ?? [])];
  const proof = proofs.find((p) => p.songId === songId);

  return (
    <PageScreen title="등록시점 증명" meta="모든 곡에는 파일 해시와 등록시각이 무료로 기록돼요. 증명서는 그 기록을 문서로 받는 선택 기능이에요." wide>
      <DemoNote>결제와 외부 신뢰 타임스탬프는 연결하지 않았어요. 여기서 만드는 문서는 모두 TEST 증명서예요.</DemoNote>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-6">
        <div>
          <Paper aria-labelledby="pf-what">
            <PaperTitle id="pf-what">이 증명이 말해 주는 것</PaperTitle>
            <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
              <li>이 파일(SHA-256 해시)이 SINGIT 서버 시각 기준으로 언제 등록됐는지</li>
              <li>어느 계정이 등록했는지</li>
            </ul>
            <PaperTitle>말해 주지 않는 것</PaperTitle>
            <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
              <li>법적 저작권 등록이 아니에요</li>
              <li>최초 창작이나 소유권을 보증하지 않아요</li>
              <li>표절 여부를 판정하지 않아요</li>
              <li>외부 신뢰기관 타임스탬프가 아니에요(미연동)</li>
            </ul>
          </Paper>
          <Paper aria-labelledby="pf-price">
            <PaperTitle id="pf-price">가격</PaperTitle>
            <p className="text-[16px]">
              <span className="text-[24px] font-extrabold">2,900원</span> (검토 중인 가격안)
            </p>
            <p className="field-hint">가격과 이용률은 아직 검증하지 않은 사업 가설이에요. 사업자격·법률·공급자 검토 전에는 결제를 열지 않아요.</p>
            <button type="button" className="btn-cta mt-3 w-full" disabled aria-describedby="pay-off">
              결제하고 발급 (준비 중)
            </button>
            <p id="pay-off" className="field-hint">
              결제는 비활성화되어 있어요.
            </p>
          </Paper>
        </div>

        <Paper aria-labelledby="pf-test">
          <PaperTitle id="pf-test">TEST 증명서 신청</PaperTitle>
          {!hydrated ? (
            <p role="status">불러오는 중…</p>
          ) : !me ? (
            <LoginRequired next="/proof">내 곡의 TEST 증명서를 만들려면 로그인하세요.</LoginRequired>
          ) : mine.length === 0 ? (
            <EmptyState action={<Link href="/upload" className="chip">곡 등록</Link>}>등록한 곡이 없어요.</EmptyState>
          ) : (
            <>
              <label htmlFor="pf-song" className="field-label">
                내 곡
              </label>
              <select id="pf-song" className="input" value={songId} onChange={(e) => { setPicked(e.target.value); setErr(""); }}>
                {mine.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.number} {s.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-key mt-3 w-full"
                disabled={busy || !!proof}
                onClick={async () => {
                  setBusy(true);
                  setErr("");
                  try {
                    const p = await apiFetch<Proof>("/api/me/proofs", { json: { songId } });
                    setIssuedNow((list) => [p, ...list]);
                  } catch (e) {
                    setErr(msgOf(e));
                  } finally {
                    setBusy(false);
                  }
                }}
                data-testid="issue-test"
              >
                {proof ? "TEST 증명서가 있어요" : "TEST 증명서 만들기 (무료, 결제 없음)"}
              </button>
              {err && (
                <p className="field-error" role="alert">
                  {err}
                </p>
              )}
            </>
          )}
          {proof && song && (
            <div className="relative mt-4 overflow-hidden rounded-md border-2 border-ink bg-paper p-5" data-testid="test-cert" aria-label="TEST 증명서">
              <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center text-[96px] font-black tracking-widest text-red/15 [transform:rotate(-18deg)]">
                TEST
              </span>
              <p className="relative text-[13px] font-extrabold text-red">TEST 증명서 — 법적 효력 없음</p>
              <p className="relative mt-1 text-[20px] font-extrabold">음원 등록시점 기록</p>
              <dl className="relative mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-[14px]">
                <dt className="font-bold">곡</dt>
                <dd>
                  {song.number} {song.title}
                </dd>
                <dt className="font-bold">등록 계정</dt>
                <dd>{userById(song.creatorId)?.name ?? me?.name}</dd>
                <dt className="font-bold">SHA-256</dt>
                <dd className="break-all font-mono text-[12px]">{proof.sha256}</dd>
                <dt className="font-bold">등록시각</dt>
                <dd>
                  {formatUtc(proof.registeredAt)} ({CLOCK_LABEL[song.integrity.clock]})
                </dd>
                <dt className="font-bold">문서 생성</dt>
                <dd>{formatUtc(proof.createdAt)}</dd>
                <dt className="font-bold">외부 타임스탬프</dt>
                <dd>없음 (미연동)</dd>
              </dl>
              <p className="relative mt-3 text-[12px] text-muted-silver">법적 저작권 등록이나 최초 창작·소유권 보증이 아닙니다.</p>
            </div>
          )}
        </Paper>
      </div>
    </PageScreen>
  );
}

/* ---------- 운영자 ---------- */
const REPORT_STATUS: Record<ReportStatus, string> = {
  received: "접수",
  reviewing: "검토 중",
  "taken-down": "게시중단",
  dismissed: "기각",
  appealed: "소명 접수",
  restored: "복구",
};

type AdminTab = "queue" | "songs" | "covers" | "challenges" | "users" | "logs";

type AdminReport = Report & { song: { id: string; title: string; number: number; moderationStatus: string } | null; cover: { id: string; status: string; songId: string; url: string } | null };

export function AdminView() {
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const [tab, setTab] = useState<AdminTab>("queue");

  if (!hydrated) return <LoadingScreen />;
  if (!me) {
    return (
      <PageScreen title="운영자 관리">
        <LoginRequired next="/admin">운영자 계정으로 로그인하세요.</LoginRequired>
      </PageScreen>
    );
  }
  if (me.role !== "ADMIN") return <NotFoundScreen>운영자만 볼 수 있는 화면이에요.</NotFoundScreen>;

  return (
    <PageScreen title="운영자 관리" meta="신고·권리 확인·게시 관리. 모든 처리는 서버 감사 로그에 남고 지울 수 없어요." wide>
      <Stats />
      <Tabs<AdminTab>
        label="운영 메뉴"
        value={tab}
        onChange={setTab}
        items={[
          { key: "queue", label: "처리 대기" },
          { key: "songs", label: "곡" },
          { key: "covers", label: "커버" },
          { key: "challenges", label: "챌린지" },
          { key: "users", label: "회원" },
          { key: "logs", label: "기록" },
        ]}
      />
      {tab === "queue" && <QueueTab />}
      {tab === "songs" && <SongsTab />}
      {tab === "covers" && <CoversTab />}
      {tab === "challenges" && <ChallengesTab />}
      {tab === "users" && <UsersTab />}
      {tab === "logs" && <LogsTab />}
      <Link href="/" className="btn-key">
        홈으로
      </Link>
    </PageScreen>
  );
}

interface Overview {
  users: { total: number; suspended: number };
  songs: { total: number; public: number; pending: number; rejected: number; takenDown: number; last7days: number };
  covers: { total: number; byStatus: Record<string, number> };
  challenges: Record<string, number>;
  reports: Record<string, number>;
}

function Stats() {
  const r = useRemote<Overview>("/api/admin/overview");
  const d = r.data;
  const open = d ? (d.reports.received ?? 0) + (d.reports.reviewing ?? 0) + (d.reports.appealed ?? 0) : 0;
  const items: [string, string | number][] = d
    ? [
        ["회원", d.users.total],
        ["공개 곡", d.songs.public],
        ["권리 확인 대기", d.songs.pending],
        ["최근 7일 등록", d.songs.last7days],
        ["커버", d.covers.total],
        ["참여 받는 챌린지", d.challenges.open ?? 0],
        ["처리할 신고", open],
        ["게시중단 곡", d.songs.takenDown],
      ]
    : [];
  return (
    <Paper aria-labelledby="ad-stats">
      <PaperTitle id="ad-stats">기본 통계</PaperTitle>
      {!d ? (
        <p role="status">{r.status === "loading" ? "불러오는 중…" : r.error}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-2 text-[14px] sm:grid-cols-4" data-testid="admin-stats">
          {items.map(([k, v]) => (
            <div key={k} className="rounded-md border border-silver-lo bg-white px-3 py-2">
              <dt className="text-muted-silver">{k}</dt>
              <dd className="font-retro text-[22px]">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </Paper>
  );
}

function useAction() {
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok: string | ((res: T) => string), after?: () => void) => {
    setBusy(true);
    try {
      const res = await fn();
      setMsg({ kind: "ok", text: typeof ok === "function" ? ok(res) : ok });
      after?.();
    } catch (e) {
      setMsg({ kind: "err", text: msgOf(e) });
    } finally {
      setBusy(false);
    }
  };
  const view = msg && (
    <p role={msg.kind === "err" ? "alert" : "status"} className={`mb-3 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-semibold ${msg.kind === "err" ? "text-danger-ink" : "text-ok"}`} data-testid="admin-msg">
      {msg.text}
    </p>
  );
  return { run, busy, view };
}

type TargetResult = { state?: string | null; isPublic: boolean; blockers: string[] } | null;
type ActionResult = { target: TargetResult };

/** 처리 결과 안내: 신고 처리와 게시물의 실제 공개 여부를 구분해서 말한다(검수 P2-01) */
function targetMessage(label: string, t: TargetResult): string {
  if (!t) return `${label} 처리했어요.`;
  if (t.isPublic) return `${label} 처리했어요. 게시물이 공개 상태예요.`;
  if (label === "게시중단" || label === "게시중단 유지") return `${label} 처리했어요. 게시물은 비공개예요.`;
  return `${label} 처리했어요. 다만 게시물은 ${t.blockers.join(", ")} 때문에 아직 비공개예요.`;
}

/** 신고 처리 + 권리 확인 대기 (기존 운영자 화면 구성 유지) */
function QueueTab() {
  const reportsR = useRemote<AdminReport[]>("/api/admin/reports");
  const pendingR = useRemote<{ songs: Song[]; users: User[] }>("/api/admin/songs?rights=pending", { merge: (d) => ({ users: d.users }) });
  const historyR = useRemote<{ logs: Log[] }>("/api/admin/logs?targetType=song&action=rights.");
  const { run, busy, view } = useAction();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [reasonErr, setReasonErr] = useState<Record<string, string>>({});
  const reports = (reportsR.data ?? []).filter((r) => ["received", "reviewing", "appealed"].includes(r.status) || r.status === "taken-down");
  const pending = pendingR.data?.songs ?? [];
  const reloadAll = () => {
    reportsR.reload();
    pendingR.reload();
    historyR.reload();
    void useStore.getState().refreshCatalog().catch(() => undefined);
  };

  /** 게시중단·기각·소명 수용·소명 기각은 사유 필수(서버와 같은 규칙, 2자 이상). 검토 시작만 사유 없이 가능 */
  const act = (r: AdminReport, action: "review" | "takedown" | "dismiss" | "restore" | "uphold", label: string, reason = "") =>
    run(
      () => apiFetch<ActionResult>(`/api/admin/reports/${r.id}`, { json: { action, reason } }),
      (res) => targetMessage(label, res.target),
      reloadAll,
    );

  /** 확인에는 화면에 보여 준(운영자가 들어 본) MR의 파일 ID를 함께 보낸다. 그 사이 바뀌었으면 서버가 거부한다(D-53) */
  const review = (songId: string, to: "confirmed" | "rejected", mrUrl: string | null) => {
    const reason = (reasons[songId] ?? "").trim();
    if (to === "rejected" && reason.length < 2) {
      setReasonErr((e) => ({ ...e, [songId]: "보완 요청 사유를 적어 주세요. 창작자에게 그대로 보여요." }));
      document.getElementById(`reason-${songId}`)?.focus();
      return;
    }
    setReasonErr((e) => ({ ...e, [songId]: "" }));
    void run(() => apiFetch(`/api/admin/songs/${songId}/rights`, { json: { to, reason, ...(to === "confirmed" && mrUrl ? { mrId: mrUrl.split("/").pop() } : {}) } }), to === "confirmed" ? "확인하고 공개했어요." : "보완을 요청했어요.", reloadAll);
  };

  return (
    <>
      {view}
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        <BluePanel title="신고" count={reports.length} id="ad-reports">
          {reportsR.status === "loading" ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : reports.length === 0 ? (
            <EmptyState>처리할 신고가 없어요.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {reports.map((r) => (
                <li key={r.id} className="rounded-md border border-blue-line p-3" data-testid={`report-${r.id}`}>
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-yellow px-1.5 text-[13px] font-extrabold text-ink">{REPORT_STATUS[r.status]}</span>
                    {r.origin === "system" && <span className="rounded bg-white px-1.5 text-[12px] font-extrabold text-blue">자동 경고</span>}
                    <span className="font-bold">
                      {r.reason}, {r.target.type === "song" ? `곡 ${r.song?.title ?? r.target.id}` : `커버 ${r.target.id}`}
                      {r.song?.moderationStatus === "taken-down" && <span className="ml-1.5 rounded bg-white px-1.5 text-[12px] font-extrabold text-danger-ink">게시중단됨</span>}
                    </span>
                  </p>
                  {r.detail && <p className="mt-1 text-[14px] text-muted-blue">{r.detail}</p>}
                  {r.appealText && (
                    <p className="mt-1 rounded bg-white/10 px-2 py-1 text-[14px]">
                      <b>당사자 소명:</b> {r.appealText}
                    </p>
                  )}
                  <ol className="mt-2 space-y-0.5 border-l-2 border-blue-line pl-3 text-[13px] text-muted-blue">
                    {r.log.map((l, i) => (
                      <li key={i}>
                        {formatDate(l.at)} {l.actor}: {l.action}
                      </li>
                    ))}
                  </ol>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.status === "received" && (
                      <button type="button" className="chip" disabled={busy} onClick={() => act(r, "review", "검토 시작")}>
                        검토 시작
                      </button>
                    )}
                    {(r.status === "received" || r.status === "reviewing") && (
                      <>
                        <ReasonPrompt label="게시중단" busy={busy} testId={`takedown-${r.id}`} onSubmit={(reason) => act(r, "takedown", "게시중단", reason)} />
                        <ReasonPrompt label="기각" busy={busy} testId={`dismiss-${r.id}`} onSubmit={(reason) => act(r, "dismiss", "기각", reason)} />
                      </>
                    )}
                    {r.status === "appealed" && (
                      <>
                        <ReasonPrompt label="소명 수용" busy={busy} testId={`restore-report-${r.id}`} onSubmit={(reason) => act(r, "restore", "소명 수용", reason)} />
                        <ReasonPrompt label="게시중단 유지" busy={busy} testId={`uphold-${r.id}`} onSubmit={(reason) => act(r, "uphold", "게시중단 유지", reason)} />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </BluePanel>
        <BluePanel title="권리 확인 대기 곡" count={pending.length} id="ad-pending">
          {pendingR.status === "loading" ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : pending.length === 0 ? (
            <EmptyState>확인할 곡이 없어요.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {pending.map((s) => (
                <li key={s.id} className="rounded-md border border-blue-line p-3">
                  <p className="font-bold">
                    <span className="font-retro">{s.number}</span> {s.title}, {userById(s.creatorId)?.name}
                    {s.duplicateWarning && <span className="ml-1.5 rounded bg-white px-1.5 text-[12px] font-extrabold text-danger-ink">동일 해시</span>}
                  </p>
                  <p className="text-[14px] text-muted-blue">
                    {s.rights.aiTool ? `${s.rights.aiTool}, ${s.rights.aiPlan}` : "자작/이용허락"} | {s.rights.licenseNote}
                  </p>
                  <p className="flex flex-wrap gap-x-4 gap-y-1">
                    {s.audioUrl && (
                      <a href={s.audioUrl} className="text-[14px] font-semibold text-yellow underline underline-offset-4" target="_blank" rel="noopener noreferrer">
                        원곡 파일 확인
                      </a>
                    )}
                    {s.mrUrl ? (
                      <a href={s.mrUrl} className="text-[14px] font-semibold text-yellow underline underline-offset-4" target="_blank" rel="noopener noreferrer" data-testid={`review-mr-${s.id}`}>
                        MR 파일 확인
                      </a>
                    ) : (
                      <span className="text-[14px] font-semibold text-yellow" data-testid={`review-no-mr-${s.id}`}>
                        MR 없음: 확인할 수 없어요. 보완 요청으로 MR 등록을 요청해 주세요.
                      </span>
                    )}
                  </p>
                  <label htmlFor={`reason-${s.id}`} className="mt-2 block text-[14px] font-bold">
                    처리 사유 (보완 요청 시 필수)
                  </label>
                  <textarea
                    id={`reason-${s.id}`}
                    className="input mt-1 min-h-[72px] text-ink"
                    maxLength={300}
                    value={reasons[s.id] ?? ""}
                    onChange={(e) => setReasons((r) => ({ ...r, [s.id]: e.target.value }))}
                    aria-invalid={!!reasonErr[s.id]}
                    aria-describedby={`reason-${s.id}-err`}
                    data-testid={`reason-${s.id}`}
                  />
                  <p id={`reason-${s.id}-err`} role="alert" className="mt-1 text-[14px] font-semibold text-yellow">
                    {reasonErr[s.id]}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="chip" disabled={busy || !s.mrUrl} onClick={() => review(s.id, "confirmed", s.mrUrl)} data-testid={`confirm-${s.id}`}>
                      확인, 공개
                    </button>
                    <button type="button" className="chip" disabled={busy} onClick={() => review(s.id, "rejected", null)} data-testid={`reject-${s.id}`}>
                      공개 보류, 보완 요청
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-4 text-[15px] font-extrabold text-yellow">최근 권리 처리 기록</h3>
          <ol className="mt-1 space-y-1.5 text-[13px] text-muted-blue" data-testid="rights-history">
            {(historyR.data?.logs ?? []).slice(0, 8).map((h) => (
              <li key={h.id}>
                {formatDate(h.at)} {h.actor}: {h.targetId},{" "}
                {h.from ? `${RIGHTS_STATUS_LABEL[h.from as Song["rightsStatus"]] ?? h.from} → ` : ""}
                {RIGHTS_STATUS_LABEL[h.to as Song["rightsStatus"]] ?? h.to}
                {h.reason && `, ${h.reason}`}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[13px] text-muted-blue">동일 해시 경고는 검토 신호일 뿐 권리 판정이 아니에요.</p>
        </BluePanel>
      </div>
    </>
  );
}

function ReasonPrompt({ label, onSubmit, busy, testId }: { label: string; onSubmit: (reason: string) => void; busy: boolean; testId?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) {
    return (
      <button type="button" className="chip" disabled={busy} onClick={() => setOpen(true)} data-testid={testId}>
        {label}
      </button>
    );
  }
  return (
    <form
      className="mt-1 flex w-full flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(reason);
      }}
    >
      <input className="input min-w-0 flex-1 text-ink" maxLength={300} placeholder="처리 사유 (기록에 남아요)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label={`${label} 사유`} data-testid={testId ? `${testId}-reason` : undefined} />
      <button type="submit" className="chip" disabled={busy || reason.trim().length < 2} data-testid={testId ? `${testId}-confirm` : undefined}>
        {label} 확정
      </button>
      <button type="button" className="chip" onClick={() => setOpen(false)}>
        취소
      </button>
    </form>
  );
}

type ModerationResult = { moderation: { isPublic: boolean; blockers: string[]; state?: string | null } };

function SongsTab() {
  const [filter, setFilter] = useState<"" | "rights=confirmed" | "rights=rejected" | "moderation=taken-down">("");
  const r = useRemote<{ songs: Song[]; users: User[] }>(`/api/admin/songs${filter ? `?${filter}` : ""}`, { merge: (d) => ({ users: d.users }) });
  const { run, busy, view } = useAction();
  const songs = r.data?.songs ?? [];
  return (
    <>
      {view}
      <Tabs
        label="곡 필터"
        value={filter}
        onChange={setFilter}
        items={[
          { key: "", label: "전체" },
          { key: "rights=confirmed", label: "확인 완료" },
          { key: "rights=rejected", label: "보완 요청" },
          { key: "moderation=taken-down", label: "게시중단" },
        ]}
      />
      <BluePanel title="곡" count={songs.length} id="ad-songs">
        {songs.length === 0 ? (
          <EmptyState>{r.status === "loading" ? "불러오는 중…" : "해당하는 곡이 없어요."}</EmptyState>
        ) : (
          <ul className="space-y-2">
            {songs.map((s) => (
              <li key={s.id} className="rounded-md border border-blue-line p-3" data-testid={`ad-song-${s.id}`}>
                <p className="font-bold">
                  <span className="font-retro">{s.number}</span> {s.title}, {userById(s.creatorId)?.name}
                </p>
                <p className="text-[13px] text-muted-blue">
                  권리 {RIGHTS_STATUS_LABEL[s.rightsStatus]}, {s.moderationStatus === "taken-down" ? "게시중단" : "게시 중"}, 등록 {formatDate(s.createdAt)}
                </p>
                {s.sanctions && (s.sanctions.adminHidden || s.sanctions.openTakedowns > 0) && (
                  <p className="text-[13px] font-semibold text-yellow" data-testid={`ad-song-sanctions-${s.id}`}>
                    제재 원인: {[s.sanctions.adminHidden && "운영자 직접 숨김", s.sanctions.openTakedowns > 0 && `게시중단·소명 중 신고 ${s.sanctions.openTakedowns}건`].filter(Boolean).join(", ")}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {s.sanctions?.adminHidden ? (
                    <ReasonPrompt
                      label="운영자 숨김 해제"
                      busy={busy}
                      testId={`restore-${s.id}`}
                      onSubmit={(reason) =>
                        run(() => apiFetch<ModerationResult>(`/api/admin/songs/${s.id}/moderation`, { json: { to: "active", reason } }), (res) => targetMessage("운영자 숨김 해제", res.moderation), r.reload)
                      }
                    />
                  ) : (
                    <ReasonPrompt
                      label="숨기기(게시중단)"
                      busy={busy}
                      testId={`hide-${s.id}`}
                      onSubmit={(reason) => run(() => apiFetch<ModerationResult>(`/api/admin/songs/${s.id}/moderation`, { json: { to: "taken-down", reason } }), "게시중단했어요.", r.reload)}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </BluePanel>
    </>
  );
}

function CoversTab() {
  const [status, setStatus] = useState<"" | "reported" | "removed">("");
  const r = useRemote<{ covers: (Cover & { song: { id: string; title: string; number: number } })[]; users: User[] }>(`/api/admin/covers${status ? `?status=${status}` : ""}`, { merge: (d) => ({ users: d.users }) });
  const { run, busy, view } = useAction();
  const covers = r.data?.covers ?? [];
  return (
    <>
      {view}
      <Tabs label="커버 필터" value={status} onChange={setStatus} items={[{ key: "", label: "전체" }, { key: "reported", label: "신고 검토 중" }, { key: "removed", label: "숨김" }]} />
      <BluePanel title="커버" count={covers.length} id="ad-covers">
        {covers.length === 0 ? (
          <EmptyState>{r.status === "loading" ? "불러오는 중…" : "해당하는 커버가 없어요."}</EmptyState>
        ) : (
          <ul className="space-y-2">
            {covers.map((c) => (
              <li key={c.id} className="rounded-md border border-blue-line p-3" data-testid={`ad-cover-${c.id}`}>
                <p className="font-bold">
                  <span className="font-retro">{c.song.number}</span> {c.song.title}, {userById(c.singerId)?.name}
                </p>
                <p className="break-all text-[13px] text-muted-blue">
                  {PLATFORM_LABEL[c.platform]}, {c.status === "valid" ? "공개" : c.status === "reported" ? "신고 검토 중" : "숨김"}, {c.url}
                </p>
                <p className="text-[13px] text-muted-blue" data-testid={`ad-cover-consent-${c.id}`}>
                  {c.record?.consent === "agreed" && c.record.consentAt
                    ? `커버 조건 동의: ${formatDate(c.record.consentAt)}, 동의한 조건 “${c.record.consentTerms}”`
                    : "커버 조건 동의 기록 없음(동의 기록 도입 전 데이터)"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {c.record?.adminRemoved ? (
                    <ReasonPrompt
                      label="운영자 내림 해제"
                      busy={busy}
                      onSubmit={(reason) => run(() => apiFetch<ModerationResult>(`/api/admin/covers/${c.id}`, { json: { to: "valid", reason } }), (res) => targetMessage("운영자 내림 해제", res.moderation), r.reload)}
                    />
                  ) : (
                    <ReasonPrompt label="숨기기" busy={busy} testId={`hide-cover-${c.id}`} onSubmit={(reason) => run(() => apiFetch(`/api/admin/covers/${c.id}`, { json: { to: "removed", reason } }), "숨겼어요.", r.reload)} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </BluePanel>
    </>
  );
}

function ChallengesTab() {
  const r = useRemote<{ challenges: (Challenge & { song: { id: string; title: string; number: number } })[]; users: User[] }>("/api/admin/challenges", { merge: (d) => ({ users: d.users }) });
  const { run, busy, view } = useAction();
  const list = r.data?.challenges ?? [];
  return (
    <>
      {view}
      <BluePanel title="챌린지" count={list.length} id="ad-challenges">
        <p className="mb-2 text-[13px] text-muted-blue">보상은 당사자끼리 직접 주고받아요. SINGIT은 보상금을 받거나 보관·지급·보증하지 않아요.</p>
        {list.length === 0 ? (
          <EmptyState>{r.status === "loading" ? "불러오는 중…" : "챌린지가 없어요."}</EmptyState>
        ) : (
          <ul className="space-y-2">
            {list.map((c) => (
              <li key={c.id} className="rounded-md border border-blue-line p-3" data-testid={`ad-ch-${c.id}`}>
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  <StatusPill status={c.status} /> {c.title}
                </p>
                <p className="text-[13px] text-muted-blue">
                  <span className="font-retro">{c.song.number}</span> {c.song.title}, {userById(c.ownerId)?.name} 개최, {formatDate(c.deadline)} 마감
                </p>
                {c.status !== "cancelled" && c.status !== "selected" && (
                  <div className="mt-2">
                    <ReasonPrompt label="운영 취소" busy={busy} onSubmit={(reason) => run(() => apiFetch(`/api/admin/challenges/${c.id}/cancel`, { json: { reason } }), `'${CHALLENGE_STATUS_LABEL.cancelled}'로 바꿨어요.`, r.reload)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </BluePanel>
    </>
  );
}

interface AdminUser {
  id: string;
  handle: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "WITHDRAWN";
  isDemo: boolean;
  createdAt: string;
  songs: number;
  covers: number;
}

function UsersTab() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const r = useRemote<{ users: AdminUser[] }>(`/api/admin/users${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  const me = useStore((s) => s.me);
  const { run, busy, view } = useAction();
  const users = r.data?.users ?? [];
  return (
    <>
      {view}
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }} role="search">
        <input className="input min-w-0 flex-1" placeholder="아이디·이름·이메일" value={q} onChange={(e) => setQ(e.target.value)} aria-label="회원 검색" maxLength={60} />
        <button type="submit" className="btn-key">
          검색
        </button>
      </form>
      <BluePanel title="회원" count={users.length} id="ad-users">
        {users.length === 0 ? (
          <EmptyState>{r.status === "loading" ? "불러오는 중…" : "해당하는 회원이 없어요."}</EmptyState>
        ) : (
          <ul className="space-y-2">
            {users.map((u) => (
              <li key={u.id} className="rounded-md border border-blue-line p-3" data-testid={`ad-user-${u.handle}`}>
                <p className="font-bold">
                  {u.name} <span className="text-[13px] text-muted-blue">{u.status === "WITHDRAWN" ? "개인정보 삭제됨" : `@${u.handle}`}</span>
                  {u.role === "ADMIN" && <span className="ml-1.5 rounded bg-yellow px-1.5 text-[12px] font-extrabold text-ink">운영자</span>}
                  {u.status === "SUSPENDED" && <span className="ml-1.5 rounded bg-white px-1.5 text-[12px] font-extrabold text-danger-ink">이용 정지</span>}
                  {u.isDemo && <span className="ml-1.5 rounded bg-white px-1.5 text-[12px] font-extrabold text-blue">시연</span>}
                </p>
                <p className="text-[13px] text-muted-blue">
                  {u.status !== "WITHDRAWN" && `${u.email}, `}곡 {u.songs}, 커버 {u.covers}, 가입 {formatDate(u.createdAt)}
                </p>
                {u.id !== me?.id && u.status !== "WITHDRAWN" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {u.status === "ACTIVE" ? (
                      <ReasonPrompt label="이용 정지" busy={busy} testId={`suspend-${u.handle}`} onSubmit={(reason) => run(() => apiFetch(`/api/admin/users/${u.id}`, { method: "PATCH", json: { status: "SUSPENDED", reason } }), "이용을 정지했어요.", r.reload)} />
                    ) : (
                      <ReasonPrompt label="정지 해제" busy={busy} onSubmit={(reason) => run(() => apiFetch(`/api/admin/users/${u.id}`, { method: "PATCH", json: { status: "ACTIVE", reason } }), "정지를 해제했어요.", r.reload)} />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </BluePanel>
    </>
  );
}

interface Log {
  id: string;
  at: string;
  actor: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  from: string | null;
  to: string | null;
  reason: string;
}

function LogsTab() {
  const [type, setType] = useState<"" | "song" | "cover" | "challenge" | "report" | "user">("");
  const r = useRemote<{ logs: Log[]; nextCursor: string | null }>(`/api/admin/logs${type ? `?targetType=${type}` : ""}`);
  const logs = r.data?.logs ?? [];
  return (
    <>
      <Tabs
        label="기록 대상"
        value={type}
        onChange={setType}
        items={[
          { key: "", label: "전체" },
          { key: "song", label: "곡" },
          { key: "cover", label: "커버" },
          { key: "challenge", label: "챌린지" },
          { key: "report", label: "신고" },
          { key: "user", label: "회원" },
        ]}
      />
      <BluePanel title="운영·처리 기록" count={logs.length} id="ad-logs">
        <p className="mb-2 text-[13px] text-muted-blue">기록은 추가만 되고 수정·삭제할 수 없어요(최근 100건).</p>
        {logs.length === 0 ? (
          <EmptyState>{r.status === "loading" ? "불러오는 중…" : "기록이 없어요."}</EmptyState>
        ) : (
          <ol className="space-y-1.5 text-[13px]" data-testid="audit-logs">
            {logs.map((l) => (
              <li key={l.id} className="border-l-2 border-blue-line pl-3">
                <span className="font-bold">{l.action}</span> {l.targetType}:{l.targetId}
                {l.from || l.to ? ` ${l.from ?? "-"} → ${l.to ?? "-"}` : ""}
                <span className="block text-muted-blue">
                  {formatUtc(l.at)}, {l.actor}
                  {l.reason && `, ${l.reason}`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </BluePanel>
    </>
  );
}
