"use client";

import Link from "next/link";
import { use, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { togglePlay } from "@/lib/audio";
import { ApiClientError, apiFetch } from "@/lib/api";
import { CLOCK_LABEL, coverState, coverStateLabel, formatDate, formatUtc, hiddenReason, HIDDEN_REASON_LABEL, isAcceptingEntries, PLATFORM_LABEL, voiceCount } from "@/lib/domain";
import { useNow } from "@/lib/useNow";
import { useRemote } from "@/lib/useRemote";
import { songById, useStore, userById, useUser, type Bundle } from "@/lib/store";
import type { Report } from "@/lib/types";
import { Sheet } from "../Sheet";
import { BluePanel, EmptyState, LoadingScreen, LoginRequired, PageScreen, Paper, PaperTitle } from "../ui";
import { NotFoundScreen } from "../NotFoundScreen";
import { COVER_LINK_NOTE, CoverVideoLink } from "../CoverVideoLink";

const ORIGIN_LABEL = { ai: "AI 음악", original: "자작곡", licensed: "이용허락 받은 음악" } as const;

export function SongDetailView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const challenges = useStore((s) => s.challenges);
  const player = useStore((s) => s.player);
  const queue = useStore((s) => s.queue);
  const hydrated = useStore((s) => s.hydrated);
  const toggleQueue = useStore((s) => s.toggleQueue);
  const selectSong = useStore((s) => s.selectSong);
  const [reportOpen, setReportOpen] = useState(false);
  const now = useNow();
  const remote = useRemote<Bundle>(`/api/songs/${id}`, { merge: (d) => d });

  const song = songById(songs, id);
  const hidden = song ? hiddenReason(song) : null;
  const creator = useUser(song?.creatorId);
  if (!song && remote.status === "loading") return <LoadingScreen text="곡 정보를 불러오는 중…" />;
  // 서버가 '없음'이라고 하면(게시중단·비공개 전환 포함) 이전에 받아 둔 정보가 있어도 보여 주지 않는다
  if (!song || hidden || song.unavailable || remote.status === "not-found") {
    return <NotFoundScreen>{song && hidden ? HIDDEN_REASON_LABEL[hidden] : "없는 곡이거나 공개되지 않은 곡이에요."}</NotFoundScreen>;
  }

  const v = voiceCount(song.id, covers);
  const st = coverState(song, covers);
  const songCovers = covers.filter((c) => c.songId === song.id);
  const validCovers = songCovers.filter((c) => c.status === "valid");
  const hiddenCount = songCovers.length - validCovers.length;
  const openChallenges = challenges.filter((c) => c.songId === song.id && isAcceptingEntries(c, now));
  const isCurrent = player.songId === song.id;
  const curMode = isCurrent ? player.mode : null;
  const playing = curMode === "original" && player.status === "playing";
  const loading = curMode === "original" && player.status === "loading";
  const mrPlaying = curMode === "mr" && player.status === "playing";
  const mrLoading = curMode === "mr" && player.status === "loading";
  const reserved = hydrated && queue.includes(song.id);

  return (
    <PageScreen
      eyebrow={<span className="font-retro">{song.number}번 곡</span>}
      title={song.title}
      meta={
        <div className="flex flex-wrap items-end justify-between gap-2">
          <span>
            {creator?.withdrawn ? (
              creator.name
            ) : (
              <Link href={`/profile/${creator?.handle}`} className="underline underline-offset-4 hover:text-cream">
                {creator?.name}
              </Link>
            )}{" "}
            작곡, {song.genre}, {song.voice}, <span className="whitespace-nowrap">빠르기 {song.bpm}</span>
          </span>
          <span className="badge-yellow">목소리 {v}</span>
        </div>
      }
    >
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
        <div>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:mb-5 lg:grid-cols-3">
            <button type="button" className="btn-key" onClick={() => togglePlay(song.id, "original")} aria-pressed={playing} aria-describedby="tone-note" data-testid="detail-play">
              {loading && <Loader2 aria-hidden size={16} className="spin" />}
              {playing ? "원곡 일시정지" : song.audioUrl ? "원곡 미리듣기" : "미리듣기 없음"}
            </button>
            <button type="button" className="btn-key" aria-pressed={reserved} onClick={() => toggleQueue(song.id)}>
              {reserved ? "예약됨" : "예약하기"}
            </button>
            <Link
              href={`/songs/${song.id}/sing`}
              className="btn-cta col-span-2 lg:col-span-1"
              onClick={() => selectSong(song.id)}
              data-testid="detail-sing"
            >
              이 곡 부르기
            </Link>
          </div>
          <p id="tone-note" className="-mt-1 mb-3 text-[13px] text-muted-silver">
            {song.integrity.clock === "demo-fixture" ? "시연 데이터라 원곡과 MR 모두 짧은 테스트 톤(사인파)이 재생돼요. " : ""}재생은 하단 플레이어에서도 멈출 수 있어요.
          </p>
          {isCurrent && player.status === "error" && (
            <p role="alert" className="mb-3 rounded-md bg-ink px-3 py-2 text-[15px] font-semibold text-yellow">
              {player.errorDetail}
            </p>
          )}

          <BluePanel title="커버" count={v} id="covers-heading">
            <p className="mb-2 text-[14px] text-muted-blue">{coverStateLabel(st, v)}</p>
            {validCovers.length === 0 ? (
              <EmptyState
                action={
                  st !== "closed" && (
                    <Link href={`/songs/${song.id}/sing`} className="chip">
                      첫 커버 등록하기
                    </Link>
                  )
                }
              >
                아직 이 곡을 부른 사람이 없어요. 첫 목소리가 되어 주세요.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-blue-line" data-testid="cover-list">
                {validCovers.map((c) => {
                  const singer = userById(c.singerId);
                  return (
                    <li key={c.id} className="flex items-center gap-3 py-3">
                      <span className="min-w-0 flex-1">
                        {singer?.withdrawn ? (
                          <span className="block truncate text-[17px] font-bold">{singer.name}</span>
                        ) : (
                          <Link href={`/profile/${singer?.handle}`} className="block truncate text-[17px] font-bold hover:underline">
                            {singer?.name ?? "가창자"}
                          </Link>
                        )}
                        <span className="block text-[14px] text-muted-blue">
                          {PLATFORM_LABEL[c.platform]}, {formatDate(c.createdAt)}
                          {c.note && `, ${c.note}`}
                        </span>
                      </span>
                      <CoverVideoLink cover={c} singerName={singer?.name ?? "가창자"} />
                    </li>
                  );
                })}
              </ul>
            )}
            {validCovers.length > 0 && <p className="mt-2 text-[13px] text-muted-blue">{COVER_LINK_NOTE}</p>}
            {hiddenCount > 0 && <p className="mt-2 text-[13px] text-muted-blue">신고 검토 중이거나 게시중단된 커버 {hiddenCount}개는 목록과 목소리 수에서 빠져 있어요.</p>}
          </BluePanel>

          <Paper aria-labelledby="lyrics-heading">
            <PaperTitle id="lyrics-heading">가사</PaperTitle>
            <p className="whitespace-pre-line text-[17px] leading-[1.8]">{song.lyrics}</p>
          </Paper>
        </div>

        <div>
          {openChallenges.length > 0 && (
            <BluePanel title="참여 받는 챌린지" id="ch-heading">
              <ul>
                {openChallenges.map((c) => (
                  <li key={c.id}>
                    <Link href={`/challenges/${c.id}`} className="block rounded py-2 font-bold underline-offset-4 hover:underline">
                      {c.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </BluePanel>
          )}

          <Paper aria-labelledby="mr-heading">
            <PaperTitle id="mr-heading">MR</PaperTitle>
            {song.mrUrl ? (
              <>
                {/* MR도 전역 플레이어 하나로 재생한다(페이지 안 별도 <audio>를 두지 않음) */}
                <button type="button" className="btn-key w-full" onClick={() => togglePlay(song.id, "mr")} aria-pressed={mrPlaying} data-testid="detail-mr">
                  {mrLoading && <Loader2 aria-hidden size={16} className="spin" />}
                  {mrPlaying ? "MR 일시정지" : "MR 재생"}
                </button>
                <p className="field-hint">MR을 틀면 원곡 미리듣기는 멈춰요. 하단 플레이어에서 MR 표시와 함께 이어서 조작할 수 있어요. MR을 틀어 두고 내 기기로 녹음해 SNS에 올려 주세요. SINGIT에서 녹음하거나 믹싱하지는 않아요.</p>
              </>
            ) : (
              <p className="text-[15px] text-muted-silver">창작자가 MR을 올리지 않았어요. 원곡을 듣고 자유롭게 불러 주세요.</p>
            )}
          </Paper>

          <Paper aria-labelledby="rights-heading">
            <PaperTitle id="rights-heading">이용허락과 권리</PaperTitle>
            <dl className="grid grid-cols-[88px_1fr] gap-x-3 gap-y-2 text-[15px]">
              <dt className="font-bold">곡 유형</dt>
              <dd>{ORIGIN_LABEL[song.rights.origin]}</dd>
              {song.rights.aiTool && (
                <>
                  <dt className="font-bold">생성 도구</dt>
                  <dd>
                    {song.rights.aiTool}, {song.rights.aiPlan}
                  </dd>
                </>
              )}
              <dt className="font-bold">커버 조건</dt>
              <dd>{song.rights.coverTerms}</dd>
              <dt className="font-bold">권리 진술</dt>
              <dd>{song.rights.licenseNote}</dd>
            </dl>
          </Paper>

          <Paper aria-labelledby="integrity-heading">
            <PaperTitle id="integrity-heading">등록 기록</PaperTitle>
            <dl className="text-[14px]">
              <dt className="font-bold">원본 SHA-256</dt>
              <dd className="mb-2 break-all font-mono text-[13px]" data-testid="sha256">
                {song.integrity.sha256}
              </dd>
              <dt className="font-bold">등록시각</dt>
              <dd>
                {formatUtc(song.integrity.registeredAt)} <span className="text-muted-silver">({CLOCK_LABEL[song.integrity.clock]})</span>
              </dd>
            </dl>
            <p className="field-hint">서버가 파일을 받은 시점에 계산한 해시와 UTC 시각 기록이에요. 법적 저작권 등록이나 최초 창작·소유권을 보증하지 않아요.</p>
          </Paper>

          <button type="button" className="mb-4 min-h-[44px] px-1 text-[15px] font-semibold text-muted-silver underline underline-offset-4" onClick={() => setReportOpen(true)} data-testid="report-open">
            이 곡 신고하기
          </button>
        </div>
      </div>

      <ReportSheet open={reportOpen} onClose={() => setReportOpen(false)} songId={song.id} />
    </PageScreen>
  );
}

const REASONS: Report["reason"][] = ["권리 침해", "부적절한 콘텐츠", "스팸", "기타"];

function ReportSheet({ open, onClose, songId }: { open: boolean; onClose: () => void; songId: string }) {
  const me = useStore((s) => s.me);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<Report["reason"] | "">("");
  const [detail, setDetail] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const uid = useId(); // 숨겨 보존된 다른 상세 화면과 id·radio name이 겹치지 않게

  const close = () => {
    onClose();
    setTimeout(() => {
      setDone(false);
      setReason("");
      setDetail("");
      setErr("");
    }, 0);
  };

  return (
    <Sheet open={open} onClose={close} title="곡 신고" testId="report-sheet">
      {done ? (
        <div role="status">
          <p className="text-[17px] font-bold">신고를 접수했어요.</p>
          <p className="mt-1 text-[15px] text-muted-blue">운영자가 확인하고 처리해요. 접수만으로 곡이 내려가지는 않아요.</p>
          <button type="button" className="btn-key mt-4 w-full" onClick={close}>
            닫기
          </button>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            if (!reason) {
              setErr("신고 사유를 고르세요.");
              return;
            }
            setBusy(true);
            try {
              await apiFetch("/api/reports", { json: { targetType: "song", targetId: songId, reason, detail: detail.trim().slice(0, 1000) } });
              setDone(true);
            } catch (e2) {
              setErr(e2 instanceof ApiClientError ? e2.message : "잠시 후 다시 시도해 주세요.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {!me && (
            <div className="mb-3 text-ink">
              <LoginRequired next={`/songs/${songId}`}>신고하려면 로그인하세요. 처리 결과를 알려 드리기 위해서예요.</LoginRequired>
            </div>
          )}
          <fieldset>
            <legend className="mb-2 font-bold">사유</legend>
            <div className="grid grid-cols-2 gap-2">
              {REASONS.map((r) => (
                <label key={r} className="flex min-h-[44px] items-center gap-2 rounded-md border border-white/60 px-3">
                  <input type="radio" name={`${uid}-reason`} value={r} checked={reason === r} onChange={() => setReason(r)} className="h-5 w-5 accent-yellow" />
                  {r}
                </label>
              ))}
            </div>
          </fieldset>
          {err && (
            <p className="mt-2 font-semibold text-yellow" role="alert">
              {err}
            </p>
          )}
          <label htmlFor={`${uid}-detail`} className="mb-1 mt-3 block font-bold">
            자세한 내용 (선택)
          </label>
          <textarea id={`${uid}-detail`} className="input" maxLength={1000} value={detail} onChange={(e) => setDetail(e.target.value)} />
          <button type="submit" className="btn-cta mt-4 w-full" disabled={busy || !me} data-testid="report-submit">
            {busy ? "접수하는 중…" : "신고 접수"}
          </button>
        </form>
      )}
    </Sheet>
  );
}
