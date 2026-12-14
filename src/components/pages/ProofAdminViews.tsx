"use client";

import Link from "next/link";
import { useState } from "react";
import { DEMO_ME_ID } from "@/lib/demo/fixtures";
import { formatDate, formatUtc, RIGHTS_STATUS_LABEL } from "@/lib/domain";
import { songById, useStore, userById } from "@/lib/store";
import type { Report } from "@/lib/types";
import { BluePanel, DemoNote, EmptyState, PageScreen, Paper, PaperTitle } from "../ui";

/* ---------- 선택적 등록시점 증명 ---------- */
export function ProofView() {
  const songs = useStore((s) => s.songs);
  const mine = songs.filter((s) => s.creatorId === DEMO_ME_ID);
  const [songId, setSongId] = useState(mine[0]?.id ?? "");
  const [issued, setIssued] = useState<string | null>(null);
  const song = songById(songs, songId);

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
          <PaperTitle id="pf-test">TEST 증명서 미리보기</PaperTitle>
          <label htmlFor="pf-song" className="field-label">
            내 곡
          </label>
          <select id="pf-song" className="input" value={songId} onChange={(e) => { setSongId(e.target.value); setIssued(null); }}>
            {mine.map((s) => (
              <option key={s.id} value={s.id}>
                {s.number} {s.title}
              </option>
            ))}
          </select>
          <button type="button" className="btn-key mt-3 w-full" onClick={() => setIssued(new Date().toISOString())} data-testid="issue-test">
            TEST 증명서 만들기 (무료, 시연)
          </button>
          {issued && song && (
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
                <dd>{userById(song.creatorId)?.name}</dd>
                <dt className="font-bold">SHA-256</dt>
                <dd className="break-all font-mono text-[12px]">{song.integrity.sha256}</dd>
                <dt className="font-bold">등록시각</dt>
                <dd>
                  {formatUtc(song.integrity.registeredAt)} ({song.integrity.clock === "browser" ? "이 브라우저 시각" : "시연 데이터 고정값"})
                </dd>
                <dt className="font-bold">문서 생성</dt>
                <dd>{formatUtc(issued)}</dd>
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

/* ---------- 운영자: 신고·권리 확인 ---------- */
const REPORT_STATUS: Record<Report["status"], string> = { received: "접수", reviewing: "검토 중", "taken-down": "게시중단", dismissed: "기각" };

const ADMIN_ACTOR = "운영자(시연)";

export function AdminView() {
  const reports = useStore((s) => s.reports);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const updateReport = useStore((s) => s.updateReport);
  const updateSong = useStore((s) => s.updateSong);
  const updateCover = useStore((s) => s.updateCover);
  const reviewRights = useStore((s) => s.reviewRights);
  const pending = songs.filter((s) => s.rightsStatus === "pending");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [reasonErr, setReasonErr] = useState<Record<string, string>>({});
  const history = songs
    .flatMap((s) => s.rightsLog.map((l) => ({ ...l, song: s })))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 8);

  const act = (r: Report, status: Report["status"], action: string) => {
    const at = new Date().toISOString();
    updateReport({ ...r, status, log: [...r.log, { at, actor: ADMIN_ACTOR, action }] });
    if (r.target.type === "cover") {
      if (status === "taken-down") updateCover(r.target.id, { status: "removed" });
      // 기각은 '신고 검토 중' 표시만 되돌린다. 다른 처리로 이미 게시중단된 커버를 다시 노출하지 않는다.
      if (status === "dismissed" && covers.find((c) => c.id === r.target.id)?.status === "reported") updateCover(r.target.id, { status: "valid" });
    } else if (status === "taken-down") {
      // 곡 게시중단: 권리 상태와 별개로 게시 상태를 내린다 → 홈·탐색·프로필·상세·참여·재생에서 모두 빠진다
      updateSong(r.target.id, { moderationStatus: "taken-down" });
    }
  };

  const review = (songId: string, to: "confirmed" | "rejected") => {
    const reason = (reasons[songId] ?? "").trim();
    if (to === "rejected" && !reason) {
      setReasonErr((e) => ({ ...e, [songId]: "보완 요청 사유를 적어 주세요. 창작자에게 그대로 보여요." }));
      document.getElementById(`reason-${songId}`)?.focus();
      return;
    }
    reviewRights(songId, to, reason || "권리 진술 확인, 공개", ADMIN_ACTOR);
    setReasonErr((e) => ({ ...e, [songId]: "" }));
  };

  return (
    <PageScreen title="운영자 관리" meta="신고 처리와 권리 확인. 처리 내역은 이 브라우저의 시연 기록에 남아요." wide>
      <DemoNote>시연 화면이에요. 권한 확인 없이 열리고, 기록은 이 브라우저에만 저장돼요. 운영자 권한 확인과 서버 감사 로그는 Phase 2에서 만들어요.</DemoNote>
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        <BluePanel title="신고" count={reports.length} id="ad-reports">
          {reports.length === 0 ? (
            <EmptyState>처리할 신고가 없어요.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {reports.map((r) => (
                <li key={r.id} className="rounded-md border border-blue-line p-3" data-testid={`report-${r.id}`}>
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-yellow px-1.5 text-[13px] font-extrabold text-ink">{REPORT_STATUS[r.status]}</span>
                    <span className="font-bold">
                      {r.reason}, {r.target.type === "song" ? `곡 ${songById(songs, r.target.id)?.title ?? r.target.id}` : `커버 ${r.target.id}`}
                      {r.target.type === "song" && songById(songs, r.target.id)?.moderationStatus === "taken-down" && (
                        <span className="ml-1.5 rounded bg-white px-1.5 text-[12px] font-extrabold text-danger-ink">게시중단됨</span>
                      )}
                    </span>
                  </p>
                  {r.detail && <p className="mt-1 text-[14px] text-muted-blue">{r.detail}</p>}
                  <ol className="mt-2 space-y-0.5 border-l-2 border-blue-line pl-3 text-[13px] text-muted-blue">
                    {r.log.map((l, i) => (
                      <li key={i}>
                        {formatDate(l.at)} {l.actor}: {l.action}
                      </li>
                    ))}
                  </ol>
                  {(r.status === "received" || r.status === "reviewing") && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {r.status === "received" && (
                        <button type="button" className="chip" onClick={() => act(r, "reviewing", "검토 시작, 당사자에게 소명 요청")}>
                          검토 시작
                        </button>
                      )}
                      <button type="button" className="chip" onClick={() => act(r, "taken-down", "게시중단 결정")}>
                        게시중단
                      </button>
                      <button type="button" className="chip" onClick={() => act(r, "dismissed", "신고 기각, 게시 유지")}>
                        기각
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </BluePanel>
        <BluePanel title="권리 확인 대기 곡" count={pending.length} id="ad-pending">
          {pending.length === 0 ? (
            <EmptyState>확인할 곡이 없어요.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {pending.map((s) => (
                <li key={s.id} className="rounded-md border border-blue-line p-3">
                  <p className="font-bold">
                    <span className="font-retro">{s.number}</span> {s.title}, {userById(s.creatorId)?.name}
                  </p>
                  <p className="text-[14px] text-muted-blue">
                    {s.rights.aiTool ? `${s.rights.aiTool}, ${s.rights.aiPlan}` : "자작/이용허락"} | {s.rights.licenseNote}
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
                    <button type="button" className="chip" onClick={() => review(s.id, "confirmed")} data-testid={`confirm-${s.id}`}>
                      확인, 공개
                    </button>
                    <button type="button" className="chip" onClick={() => review(s.id, "rejected")} data-testid={`reject-${s.id}`}>
                      공개 보류, 보완 요청
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-4 text-[15px] font-extrabold text-yellow">최근 권리 처리 기록</h3>
          <ol className="mt-1 space-y-1.5 text-[13px] text-muted-blue" data-testid="rights-history">
            {history.map((h, i) => (
              <li key={`${h.song.id}-${i}`}>
                {formatDate(h.at)} {h.actor}: <span className="font-retro">{h.song.number}</span> {h.song.title},{" "}
                {h.from ? `${RIGHTS_STATUS_LABEL[h.from]} → ` : ""}
                {RIGHTS_STATUS_LABEL[h.to]}
                {h.reason && `, ${h.reason}`}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[13px] text-muted-blue">동일 해시 경고는 검토 신호일 뿐 권리 판정이 아니에요.</p>
        </BluePanel>
      </div>
      <Link href="/" className="btn-key">
        홈으로
      </Link>
    </PageScreen>
  );
}
