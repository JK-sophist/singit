"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useId, useState } from "react";
import { DEMO_ME_ID, notices, proofs, users } from "@/lib/demo/fixtures";
import {
  coverState,
  coverStateLabel,
  formatDate,
  formatUtc,
  hiddenReason,
  isPublic,
  PLATFORM_LABEL,
  RIGHTS_STATUS_LABEL,
  voiceCount,
  type HiddenReason,
} from "@/lib/domain";
import type { Song } from "@/lib/types";
import { songById, useStore, userById } from "@/lib/store";
import { NotFoundScreen } from "../NotFoundScreen";
import { BluePanel, DemoNote, EmptyState, PageScreen, Paper, PaperTitle, RowLink, Tabs } from "../ui";

/* ---------- 로그인 ---------- */
export function LoginView() {
  const setLoggedIn = useStore((s) => s.setLoggedIn);
  const loggedIn = useStore((s) => s.loggedIn);
  const router = useRouter();
  const me = userById(DEMO_ME_ID);
  return (
    <PageScreen title="로그인" meta="한 계정으로 곡을 올리는 창작자도, 커버하는 가창자도 될 수 있어요.">
      <DemoNote>Phase 1 시연에서는 실제 인증을 하지 않아요. 시연 계정으로 화면을 둘러볼 수 있어요.</DemoNote>
      <Paper>
        <button
          type="button"
          className="btn-cta w-full"
          onClick={() => {
            setLoggedIn(true);
            router.push("/my");
          }}
          data-testid="demo-login"
        >
          시연 계정({me?.name})으로 계속하기
        </button>
        {loggedIn && (
          <button type="button" className="btn-key mt-3 w-full" onClick={() => setLoggedIn(false)}>
            로그아웃
          </button>
        )}
        <div className="mt-5 border-t border-silver-lo pt-4">
          <p className="field-label">이메일 로그인</p>
          <p className="text-[15px] text-muted-silver">실제 계정 로그인은 Phase 2에서 연결해요.</p>
        </div>
      </Paper>
    </PageScreen>
  );
}

/* ---------- MY ---------- */
type MyTab = "songs" | "covers" | "queue" | "proof";

export function MyView() {
  const loggedIn = useStore((s) => s.loggedIn);
  const hydrated = useStore((s) => s.hydrated);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const queue = useStore((s) => s.queue);
  const removeFromQueue = useStore((s) => s.removeFromQueue);
  const resetDemo = useStore((s) => s.resetDemo);
  const [tab, setTab] = useState<MyTab>("songs");
  const [confirmReset, setConfirmReset] = useState(false);
  const me = userById(DEMO_ME_ID)!;

  if (!hydrated) return <p className="p-6 text-center">불러오는 중…</p>;
  if (!loggedIn) {
    return (
      <PageScreen title="MY" back={false} meta="내 곡, 참여작, 예약 곡을 보려면 로그인하세요.">
        <Paper>
          <Link href="/login" className="btn-cta w-full">
            로그인
          </Link>
        </Paper>
      </PageScreen>
    );
  }

  const mySongs = songs.filter((s) => s.creatorId === DEMO_ME_ID);
  const myCovers = covers.filter((c) => c.singerId === DEMO_ME_ID);
  const myProofs = proofs.filter((p) => mySongs.some((s) => s.id === p.songId));

  return (
    <PageScreen title={me.name} back={false} meta={me.bio} wide>
      <Tabs<MyTab>
        label="MY 메뉴"
        value={tab}
        onChange={setTab}
        items={[
          { key: "songs", label: `등록곡 ${mySongs.length}` },
          { key: "covers", label: `참여작 ${myCovers.length}` },
          { key: "queue", label: `예약 ${queue.length}` },
          { key: "proof", label: "증명 이력" },
        ]}
      />
      {tab === "songs" && (
        <BluePanel title="내가 등록한 곡" count={mySongs.length} id="my-songs" action={<Link href="/upload" className="chip">곡 등록</Link>}>
          {mySongs.length === 0 ? (
            <EmptyState>아직 등록한 곡이 없어요.</EmptyState>
          ) : (
            <ul className="divide-y divide-blue-line">
              {mySongs.map((s) => (
                <li key={s.id}>
                  <RowLink href={isPublic(s) ? `/songs/${s.id}` : `/my/songs/${s.id}`} testId={`my-song-${s.number}`}>
                    <span className="font-retro w-[60px] shrink-0 text-[20px]">{s.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-extrabold">{s.title}</span>
                      <span className="block text-[14px] text-muted-blue">
                        {isPublic(s) ? coverStateLabel(coverState(s, covers), voiceCount(s.id, covers)) : MY_HIDDEN_LABEL[hiddenReason(s)!]}
                      </span>
                    </span>
                    {!isPublic(s) && <span className="shrink-0 rounded bg-silver px-2 py-0.5 text-[13px] font-extrabold text-ink">비공개</span>}
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </BluePanel>
      )}
      {tab === "covers" && (
        <BluePanel title="내가 부른 곡" count={myCovers.length} id="my-covers">
          {myCovers.length === 0 ? (
            <EmptyState action={<Link href="/explore?status=waiting-first" className="chip">첫 커버 대기 곡 찾기</Link>}>아직 참여한 커버가 없어요.</EmptyState>
          ) : (
            <ul className="divide-y divide-blue-line">
              {myCovers.map((c) => {
                const s = songById(songs, c.songId);
                return (
                  <li key={c.id}>
                    <RowLink href={`/songs/${c.songId}`}>
                      <span className="font-retro w-[60px] shrink-0 text-[20px]">{s?.number}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-extrabold">{s?.title}</span>
                        <span className="block text-[14px] text-muted-blue">
                          {PLATFORM_LABEL[c.platform]}, {formatDate(c.createdAt)}
                        </span>
                      </span>
                    </RowLink>
                  </li>
                );
              })}
            </ul>
          )}
        </BluePanel>
      )}
      {tab === "queue" && (
        <BluePanel title="예약한 곡" count={queue.length} id="my-queue">
          <p className="mb-2 text-[14px] text-muted-blue">나중에 부를 곡 목록이에요. 일정 예약이나 결제가 아니에요.</p>
          {queue.length === 0 ? (
            <EmptyState action={<Link href="/" className="chip">선곡하러 가기</Link>}>예약한 곡이 없어요.</EmptyState>
          ) : (
            <ol className="divide-y divide-blue-line">
              {queue.map((id) => {
                const s = songById(songs, id);
                if (!s) return null;
                return (
                  <li key={id} className="flex items-center gap-3 py-2">
                    <span className="font-retro w-[60px] text-[20px]">{s.number}</span>
                    {isPublic(s) ? (
                      <Link href={`/songs/${s.id}`} className="min-w-0 flex-1 truncate py-2 font-extrabold hover:underline">
                        {s.title}
                      </Link>
                    ) : (
                      <span className="min-w-0 flex-1 py-2">
                        <span className="block truncate font-extrabold">{s.title}</span>
                        <span className="block text-[13px] text-yellow">지금은 들을 수 없는 곡이에요</span>
                      </span>
                    )}
                    <button type="button" className="min-h-[44px] px-2 font-semibold text-yellow underline underline-offset-4" onClick={() => removeFromQueue(id)}>
                      빼기
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </BluePanel>
      )}
      {tab === "proof" && (
        <Paper aria-labelledby="my-proof">
          <PaperTitle id="my-proof">증명 이력</PaperTitle>
          <ul className="divide-y divide-silver-lo">
            {myProofs.map((p) => (
              <li key={p.id} className="py-3 text-[14px]">
                <p className="text-[16px] font-bold">
                  {songById(songs, p.songId)?.title}{" "}
                  {p.kind === "test-certificate" ? <span className="tag-demo ml-1">TEST 증명서</span> : <span className="ml-1 text-muted-silver">기본 기록</span>}
                </p>
                <p className="break-all font-mono text-[12px]">{p.sha256}</p>
                <p className="text-muted-silver">
                  {formatUtc(p.registeredAt)}, {p.note}
                </p>
              </li>
            ))}
          </ul>
          <Link href="/proof" className="btn-key mt-3">
            등록시점 증명 화면
          </Link>
        </Paper>
      )}

      <div className="mt-6">
        {confirmReset ? (
          <div className="paper p-4">
            <p className="font-semibold">이 브라우저에서 시연 중 만든 등록·커버·예약을 모두 지울까요?</p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn-cta" onClick={() => { resetDemo(); setConfirmReset(false); }}>
                지우기
              </button>
              <button type="button" className="btn-key" onClick={() => setConfirmReset(false)}>
                취소
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="min-h-[44px] font-semibold text-muted-silver underline underline-offset-4" onClick={() => setConfirmReset(true)}>
            시연 데이터 초기화
          </button>
        )}
      </div>
    </PageScreen>
  );
}

const MY_HIDDEN_LABEL: Record<HiddenReason, string> = {
  "rights-pending": "권리 확인 대기 중이라 비공개예요",
  "rights-rejected": "보완 요청을 받아 비공개예요",
  "taken-down": "신고 처리로 게시중단됐어요",
};

const ORIGIN_LABEL: Record<Song["rights"]["origin"], string> = { ai: "AI 음악", original: "자작곡", licensed: "이용허락 받은 음악" };

/* ---------- 내 곡 관리 (소유자 전용, 비공개 곡 포함) ---------- */
export function MySongView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const hydrated = useStore((s) => s.hydrated);
  const loggedIn = useStore((s) => s.loggedIn);
  const setLoggedIn = useStore((s) => s.setLoggedIn);
  const songs = useStore((s) => s.songs);
  const reports = useStore((s) => s.reports);
  const resubmit = useStore((s) => s.resubmitRights);
  const me = userById(DEMO_ME_ID)!;
  const uid = useId();
  const [form, setForm] = useState<null | { aiTool: string; aiPlan: string; licenseNote: string; reason: string }>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  if (!hydrated) return <p className="p-6 text-center">불러오는 중…</p>;
  if (!loggedIn) {
    return (
      <PageScreen title="내 곡 관리" meta="내가 등록한 곡의 공개 상태와 권리 확인 결과를 볼 수 있어요.">
        <DemoNote>Phase 1 시연에서는 실제 인증을 하지 않아요. 곡 등록도 시연 계정({me.name}) 이름으로 저장돼요.</DemoNote>
        <Paper>
          <button type="button" className="btn-cta w-full" onClick={() => setLoggedIn(true)} data-testid="demo-login-inline">
            시연 계정({me.name})으로 계속하기
          </button>
        </Paper>
      </PageScreen>
    );
  }
  const song = songs.find((s) => s.id === id);
  // 다른 사람의 곡은 비공개 정보가 보이지 않도록 '없음'으로 처리한다(Phase 2에서는 서버가 소유자를 확인)
  if (!song || song.creatorId !== DEMO_ME_ID) return <NotFoundScreen>내가 등록한 곡이 아니거나 없는 곡이에요.</NotFoundScreen>;

  const hidden = hiddenReason(song);
  const lastReject = [...song.rightsLog].reverse().find((l) => l.to === "rejected");
  const takedown = reports.filter((r) => r.target.type === "song" && r.target.id === song.id && r.status === "taken-down").at(-1);
  const canResubmit = song.rightsStatus === "rejected" || song.rightsStatus === "pending";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const er: Record<string, string> = {};
    if (song.rights.origin === "ai" && !form.aiTool.trim()) er.aiTool = "사용한 AI 도구 이름을 입력하세요.";
    if (song.rights.origin === "ai" && !form.aiPlan.trim()) er.aiPlan = "생성 당시 플랜을 입력하세요.";
    if (!form.licenseNote.trim()) er.licenseNote = "권리 진술을 입력하세요.";
    if (!form.reason.trim()) er.reason = "무엇을 보완했는지 적어 주세요. 운영자가 확인할 때 봐요.";
    setErrors(er);
    const first = Object.keys(er)[0];
    if (first) return document.getElementById(`${uid}-${first}`)?.focus();
    resubmit(
      song.id,
      {
        ...song.rights,
        aiTool: song.rights.origin === "ai" ? form.aiTool.trim().slice(0, 100) : undefined,
        aiPlan: song.rights.origin === "ai" ? form.aiPlan.trim().slice(0, 200) : undefined,
        licenseNote: form.licenseNote.trim().slice(0, 1000),
      },
      `보완 제출: ${form.reason.trim().slice(0, 300)}`,
      `${me.name}(시연)`,
    );
    setForm(null);
    setMsg("보완 내용을 제출했어요. 운영자가 다시 확인할 때까지 비공개예요.");
  };

  const field = (k: "aiTool" | "aiPlan" | "licenseNote" | "reason", label: string, multiline = false) => (
    <div className="mb-3">
      <label htmlFor={`${uid}-${k}`} className="field-label">
        {label}
      </label>
      {multiline ? (
        <textarea id={`${uid}-${k}`} className="input" maxLength={1000} value={form![k]} onChange={(e) => setForm({ ...form!, [k]: e.target.value })} aria-invalid={!!errors[k]} aria-describedby={`${uid}-${k}-err`} data-testid={`fix-${k}`} />
      ) : (
        <input id={`${uid}-${k}`} className="input" maxLength={200} value={form![k]} onChange={(e) => setForm({ ...form!, [k]: e.target.value })} aria-invalid={!!errors[k]} aria-describedby={`${uid}-${k}-err`} data-testid={`fix-${k}`} />
      )}
      <p id={`${uid}-${k}-err`} className="field-error" role="alert">
        {errors[k]}
      </p>
    </div>
  );

  return (
    <PageScreen
      eyebrow={<span className="font-retro">{song.number}번 곡</span>}
      title={song.title}
      meta={
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="rounded bg-silver px-2 py-0.5 text-[14px] font-extrabold text-ink" data-testid="my-song-state">
            {hidden ? MY_HIDDEN_LABEL[hidden] : "공개 중"}
          </span>
          <span>권리 확인: {RIGHTS_STATUS_LABEL[song.rightsStatus]}</span>
        </span>
      }
      wide
    >
      <DemoNote>내 곡 관리 화면이에요. 비공개 곡은 나만 볼 수 있어요(시연: 이 브라우저에서만). 처리 기록은 서버 감사 로그가 아니라 이 브라우저의 시연 기록이에요.</DemoNote>
      {msg && (
        <p role="status" className="mb-3 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-semibold text-ok" data-testid="my-song-msg">
          {msg}
        </p>
      )}
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        <div>
          <Paper aria-labelledby="ms-state">
            <PaperTitle id="ms-state">지금 상태</PaperTitle>
            {hidden === "taken-down" && (
              <p className="text-[16px]" data-testid="my-song-reason">
                신고({takedown?.reason ?? "사유 미기록"}) 처리 결과 게시중단됐어요. 이의가 있으면 Phase 2의 소명 절차로 다시 검토받을 수 있어요.
              </p>
            )}
            {hidden === "rights-rejected" && (
              <p className="text-[16px]" data-testid="my-song-reason">
                운영자가 보완을 요청했어요: <b>{lastReject?.reason ?? "사유 미기록"}</b>
              </p>
            )}
            {hidden === "rights-pending" && <p className="text-[16px]" data-testid="my-song-reason">운영자가 권리 정보를 확인하고 있어요. 확인되면 공개돼요.</p>}
            {!hidden && (
              <p className="text-[16px]">
                공개 중이에요.{" "}
                <Link href={`/songs/${song.id}`} className="font-semibold text-blue underline underline-offset-4">
                  공개 곡 화면 보기
                </Link>
              </p>
            )}
          </Paper>

          <Paper aria-labelledby="ms-rights">
            <PaperTitle id="ms-rights">등록한 권리 정보</PaperTitle>
            <dl className="grid grid-cols-[88px_1fr] gap-x-3 gap-y-2 text-[15px]">
              <dt className="font-bold">곡 유형</dt>
              <dd>{ORIGIN_LABEL[song.rights.origin]}</dd>
              {song.rights.origin === "ai" && (
                <>
                  <dt className="font-bold">생성 도구</dt>
                  <dd>
                    {song.rights.aiTool}, {song.rights.aiPlan}
                  </dd>
                </>
              )}
              <dt className="font-bold">권리 진술</dt>
              <dd>{song.rights.licenseNote}</dd>
              <dt className="font-bold">커버 조건</dt>
              <dd>{song.rights.coverTerms}</dd>
            </dl>
            {canResubmit &&
              (form ? (
                <form className="mt-4 border-t border-silver-lo pt-4" onSubmit={submit} noValidate data-testid="fix-form">
                  {song.rights.origin === "ai" && field("aiTool", "사용한 AI 도구")}
                  {song.rights.origin === "ai" && field("aiPlan", "생성 당시 플랜")}
                  {field("licenseNote", "권리 진술", true)}
                  {field("reason", "보완한 내용", true)}
                  <div className="flex gap-2">
                    <button type="submit" className="btn-cta" data-testid="fix-submit">
                      보완 제출
                    </button>
                    <button type="button" className="btn-key" onClick={() => { setForm(null); setErrors({}); }}>
                      취소
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="btn-key mt-4 w-full"
                  onClick={() => {
                    setMsg("");
                    setForm({ aiTool: song.rights.aiTool ?? "", aiPlan: song.rights.aiPlan ?? "", licenseNote: song.rights.licenseNote, reason: "" });
                  }}
                  data-testid="fix-open"
                >
                  권리 정보 보완하기
                </button>
              ))}
          </Paper>
        </div>
        <div>
          <Paper aria-labelledby="ms-log">
            <PaperTitle id="ms-log">권리 처리 기록</PaperTitle>
            <ol className="space-y-2 text-[14px]" data-testid="my-song-log">
              {[...song.rightsLog].reverse().map((l, i) => (
                <li key={i} className="border-l-2 border-silver-lo pl-3">
                  <span className="font-bold">
                    {l.from ? `${RIGHTS_STATUS_LABEL[l.from]} → ` : ""}
                    {RIGHTS_STATUS_LABEL[l.to]}
                  </span>
                  <span className="block text-muted-silver">
                    {formatUtc(l.at)}, {l.actor}
                  </span>
                  {l.reason && <span className="block">{l.reason}</span>}
                </li>
              ))}
            </ol>
          </Paper>
          <Paper aria-labelledby="ms-integrity">
            <PaperTitle id="ms-integrity">등록 기록</PaperTitle>
            <dl className="text-[14px]">
              <dt className="font-bold">원본 SHA-256</dt>
              <dd className="mb-2 break-all font-mono text-[13px]">{song.integrity.sha256}</dd>
              <dt className="font-bold">등록시각</dt>
              <dd>
                {formatUtc(song.integrity.registeredAt)} ({song.integrity.clock === "browser" ? "이 브라우저 시각" : "시연 데이터 고정값"})
              </dd>
            </dl>
            <p className="field-hint">파일은 서버에 올리지 않았어요. 법적 저작권 등록이나 소유권 보증이 아니에요.</p>
          </Paper>
        </div>
      </div>
      <Link href="/my" className="btn-key">
        MY로 돌아가기
      </Link>
    </PageScreen>
  );
}

/* ---------- 프로필 ---------- */
export function ProfileView({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const user = users.find((u) => u.handle === handle);
  if (!user) return <NotFoundScreen>없는 프로필이에요.</NotFoundScreen>;
  const theirSongs = songs.filter((s) => s.creatorId === user.id && isPublic(s));
  const theirCovers = covers.filter((c) => c.singerId === user.id && c.status === "valid");
  return (
    <PageScreen title={user.name} eyebrow={<span className="text-cream">@{user.handle}</span>} meta={user.bio} wide>
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        <BluePanel title="만든 곡" count={theirSongs.length} id="pf-songs">
          {theirSongs.length === 0 ? (
            <EmptyState>공개된 곡이 없어요.</EmptyState>
          ) : (
            <ul className="divide-y divide-blue-line">
              {theirSongs.map((s) => (
                <li key={s.id}>
                  <RowLink href={`/songs/${s.id}`}>
                    <span className="font-retro w-[60px] shrink-0 text-[20px]">{s.number}</span>
                    <span className="min-w-0 flex-1 truncate text-[17px] font-extrabold">{s.title}</span>
                    <span className="shrink-0 text-[13px] text-muted-blue">목소리 {voiceCount(s.id, covers)}</span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </BluePanel>
        <BluePanel title="부른 곡" count={theirCovers.length} id="pf-covers">
          {theirCovers.length === 0 ? (
            <EmptyState>아직 커버가 없어요.</EmptyState>
          ) : (
            <ul className="divide-y divide-blue-line">
              {theirCovers.map((c) => {
                const s = songById(songs, c.songId);
                return (
                  <li key={c.id}>
                    <RowLink href={`/songs/${c.songId}`}>
                      <span className="font-retro w-[60px] shrink-0 text-[20px]">{s?.number}</span>
                      <span className="min-w-0 flex-1 truncate text-[17px] font-extrabold">{s?.title}</span>
                      <span className="shrink-0 text-[13px] text-muted-blue">{PLATFORM_LABEL[c.platform]}</span>
                    </RowLink>
                  </li>
                );
              })}
            </ul>
          )}
        </BluePanel>
      </div>
    </PageScreen>
  );
}

/* ---------- 알림 ---------- */
export function NotificationsView() {
  const readIds = useStore((s) => s.readNoticeIds);
  const hydrated = useStore((s) => s.hydrated);
  const markRead = useStore((s) => s.markNoticesRead);
  const [snapshot] = useState(() => new Set(readIds));
  useEffect(() => {
    if (hydrated) markRead(notices.map((n) => n.id));
  }, [hydrated, markRead]);
  return (
    <PageScreen title="알림">
      <DemoNote>시연용 고정 알림이에요. 커버 등록·챌린지 변경 같은 새 활동이 생겨도 알림을 만들거나 보내지 않아요.</DemoNote>
      <BluePanel title="최근 알림" count={notices.length} id="nt">
        <ul className="divide-y divide-blue-line">
          {notices.map((n) => (
            <li key={n.id}>
              <RowLink href={n.href}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold">
                    {!snapshot.has(n.id) && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-yellow align-middle" aria-label="새 알림" />}
                    {n.text}
                  </span>
                  <span className="block text-[13px] text-muted-blue">{formatDate(n.createdAt)}</span>
                </span>
              </RowLink>
            </li>
          ))}
        </ul>
      </BluePanel>
    </PageScreen>
  );
}
