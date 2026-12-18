"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useEffect, useId, useRef, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api";
import {
  CLOCK_LABEL,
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
import { LEGAL_VERSION } from "@/content/legal";
import type { Challenge, Cover, Me, Notice, Report, Song, User } from "@/lib/types";
import { songById, useStore, type Bundle } from "@/lib/store";
import { useRemote } from "@/lib/useRemote";
import { NotFoundScreen } from "../NotFoundScreen";
import { BluePanel, EmptyState, LoadingScreen, LoginRequired, PageScreen, Paper, PaperTitle, RowLink, StatusPill, Tabs } from "../ui";

const msgOf = (e: unknown) => (e instanceof ApiClientError ? e.message : "잠시 후 다시 시도해 주세요.");

/** 로그인 후 돌아갈 주소: 같은 사이트 안의 경로만 허용(외부 주소로 보내지 않음) */
function safeNext(v: string | null): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return "/my";
  return v;
}

/* ---------- 로그인·회원가입 ---------- */
export function LoginView() {
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const setMe = useStore((s) => s.setMe);
  const router = useRouter();
  const search = useSearchParams();
  const next = safeNext(search.get("next"));
  const uid = useId();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [f, setF] = useState({ email: "", password: "", handle: "", name: "" });
  const [agree, setAgree] = useState({ agreeTerms: false, agreePrivacy: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!hydrated) return <LoadingScreen />;

  if (me) {
    return (
      <PageScreen title="로그인" meta="한 계정으로 곡을 올리는 창작자도, 커버하는 가창자도 될 수 있어요.">
        <Paper>
          <p className="text-[16px] font-semibold">{me.name}(으)로 로그인돼 있어요.</p>
          <div className="mt-3 grid gap-2">
            <Link href={next} className="btn-cta w-full">
              계속하기
            </Link>
            <LogoutButton />
          </div>
        </Paper>
      </PageScreen>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const er: Record<string, string> = {};
    if (!f.email.trim()) er.email = "이메일을 입력하세요.";
    if (!f.password) er.password = "비밀번호를 입력하세요.";
    else if (mode === "register" && f.password.length < 10) er.password = "비밀번호는 10자 이상이어야 해요.";
    if (mode === "register" && !/^[a-z0-9_]{3,20}$/.test(f.handle.trim().toLowerCase())) er.handle = "아이디는 영문 소문자·숫자·밑줄 3~20자예요.";
    if (mode === "register" && !f.name.trim()) er.name = "이름을 입력하세요.";
    if (mode === "register" && !agree.agreeTerms) er.agreeTerms = "이용약관에 동의해야 가입할 수 있어요.";
    if (mode === "register" && !agree.agreePrivacy) er.agreePrivacy = "개인정보 수집·이용에 동의해야 가입할 수 있어요.";
    setErrors(er);
    const first = Object.keys(er)[0];
    if (first) return document.getElementById(`${uid}-${first}`)?.focus();
    setBusy(true);
    try {
      const body = mode === "login" ? { email: f.email, password: f.password } : { email: f.email, password: f.password, handle: f.handle, name: f.name, ...agree, legalVersion: LEGAL_VERSION };
      const r = await apiFetch<{ user: Me }>(mode === "login" ? "/api/auth/login" : "/api/auth/register", { json: body });
      await setMe(r.user);
      router.push(next);
    } catch (err) {
      const fe = err instanceof ApiClientError ? err.fields : {};
      setErrors(Object.keys(fe).length ? fe : { form: msgOf(err) });
      const k = Object.keys(fe)[0];
      if (k) document.getElementById(`${uid}-${k}`)?.focus();
    } finally {
      setBusy(false);
    }
  };

  const field = (k: "email" | "password" | "handle" | "name", label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div className="mb-3">
      <label htmlFor={`${uid}-${k}`} className="field-label">
        {label}
      </label>
      <input
        id={`${uid}-${k}`}
        className="input"
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        aria-invalid={!!errors[k]}
        aria-describedby={`${uid}-${k}-err${hint ? ` ${uid}-${k}-hint` : ""}`}
        data-testid={`auth-${k}`}
        {...props}
      />
      {hint && (
        <p id={`${uid}-${k}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      <p id={`${uid}-${k}-err`} className="field-error" role="alert">
        {errors[k]}
      </p>
    </div>
  );

  return (
    <PageScreen title={mode === "login" ? "로그인" : "회원가입"} meta="한 계정으로 곡을 올리는 창작자도, 커버하는 가창자도 될 수 있어요.">
      <Paper as="form" onSubmit={submit} noValidate aria-label={mode === "login" ? "로그인" : "회원가입"}>
        {field("email", "이메일", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 254 })}
        {field("password", "비밀번호", { type: "password", autoComplete: mode === "login" ? "current-password" : "new-password", maxLength: 128 }, mode === "register" ? "10자 이상. 아이디나 이메일이 들어간 비밀번호는 쓸 수 없어요." : undefined)}
        {mode === "register" && field("handle", "아이디", { autoComplete: "username", maxLength: 20, autoCapitalize: "none" }, "프로필 주소에 쓰여요. 영문 소문자·숫자·밑줄 3~20자.")}
        {mode === "register" && field("name", "이름", { autoComplete: "nickname", maxLength: 20 }, "곡과 커버에 표시되는 이름이에요.")}
        {mode === "register" && (
          <fieldset className="mb-3">
            <legend className="field-label">가입 동의</legend>
            {([["agreeTerms", "이용약관", "terms"], ["agreePrivacy", "개인정보 수집·이용", "privacy"]] as const).map(([k, label, doc]) => (
              <div key={k}>
                <div className="flex min-h-[44px] items-center justify-between gap-3 text-[15px]">
                  <label htmlFor={`${uid}-${k}`} className="flex min-h-[44px] flex-1 items-center gap-3 font-semibold">
                    <input
                      id={`${uid}-${k}`}
                      type="checkbox"
                      className="h-6 w-6 shrink-0 accent-[var(--c-red)]"
                      checked={agree[k]}
                      onChange={(e) => setAgree({ ...agree, [k]: e.target.checked })}
                      aria-invalid={!!errors[k]}
                      aria-describedby={`${uid}-${k}-err`}
                      data-testid={`auth-${k}`}
                    />
                    {label} 동의 (필수)
                  </label>
                  <a href={`/legal/${doc}`} target="_blank" rel="noopener" className="inline-flex min-h-[44px] items-center font-semibold text-blue underline underline-offset-4" aria-label={`${label} 내용 보기(새 창)`}>
                    내용 보기
                  </a>
                </div>
                <p id={`${uid}-${k}-err`} className="field-error" role="alert">
                  {errors[k]}
                </p>
              </div>
            ))}
          </fieldset>
        )}
        {errors.form && (
          <p className="field-error mb-3" role="alert" data-testid="auth-error">
            {errors.form}
          </p>
        )}
        <button type="submit" className="btn-cta w-full" disabled={busy} data-testid="auth-submit">
          {busy ? "확인하는 중…" : mode === "login" ? "로그인" : "가입하고 시작하기"}
        </button>
        <div className="mt-5 border-t border-silver-lo pt-4 text-[15px]">
          {mode === "login" && (
            <p>
              <Link href="/password-reset" className="inline-flex min-h-[44px] items-center font-semibold text-blue underline underline-offset-4" data-testid="to-reset">
                비밀번호를 잊었나요?
              </Link>
            </p>
          )}
          {mode === "login" ? (
            <p>
              아직 계정이 없나요?{" "}
              <button type="button" className="min-h-[44px] font-semibold text-blue underline underline-offset-4" onClick={() => { setMode("register"); setErrors({}); }} data-testid="to-register">
                회원가입
              </button>
            </p>
          ) : (
            <p>
              이미 계정이 있나요?{" "}
              <button type="button" className="min-h-[44px] font-semibold text-blue underline underline-offset-4" onClick={() => { setMode("login"); setErrors({}); }} data-testid="to-login">
                로그인
              </button>
            </p>
          )}
          <p className="field-hint">가입과 곡 등록은 무료예요.</p>
        </div>
      </Paper>
    </PageScreen>
  );
}

function LogoutButton() {
  const setMe = useStore((s) => s.setMe);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-key w-full"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiFetch("/api/auth/logout", { method: "POST" });
        } finally {
          await setMe(null);
          setBusy(false);
          router.push("/");
        }
      }}
      data-testid="logout"
    >
      로그아웃
    </button>
  );
}

/* ---------- MY ---------- */
type MyTab = "songs" | "covers" | "challenges" | "queue" | "proof";

interface Proof {
  id: string;
  songId: string;
  kind: "test-certificate";
  sha256: string;
  registeredAt: string;
  note: string;
  createdAt: string;
}

interface Dashboard extends Required<Bundle> {
  notices: Notice[];
  proofs: Proof[];
  reports: Report[];
}

export function MyView() {
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const queue = useStore((s) => s.queue);
  const removeFromQueue = useStore((s) => s.removeFromQueue);
  const [tab, setTab] = useState<MyTab>("songs");
  const remote = useRemote<Dashboard>(me ? "/api/me" : null, { merge: (d) => ({ songs: d.songs, covers: d.covers, challenges: d.challenges, users: d.users }) });

  if (!hydrated) return <LoadingScreen />;
  if (!me) {
    return (
      <PageScreen title="MY" back={false} meta="내 곡, 참여작, 예약 곡을 보려면 로그인하세요.">
        <LoginRequired next="/my">로그인하면 내가 등록한 곡과 부른 곡을 볼 수 있어요.</LoginRequired>
      </PageScreen>
    );
  }
  if (remote.status === "loading" || !remote.data) {
    return remote.status === "error" ? <NotFoundScreen>{remote.error}</NotFoundScreen> : <LoadingScreen />;
  }

  const d = remote.data;
  const mySongs = songs.filter((s) => s.creatorId === me.id).sort((a, b) => b.number - a.number);
  const myCovers = d.covers.map((c) => covers.find((x) => x.id === c.id) ?? c);
  const myChallenges = d.challenges;
  const pendingAppeals = d.reports.filter((r) => r.status === "taken-down" && r.target.type === "cover");

  return (
    <PageScreen title={me.name} back={false} meta={me.bio || `@${me.handle}`} wide>
      <ProfileEdit me={me} />
      {pendingAppeals.length > 0 && (
        <Paper aria-labelledby="my-appeals">
          <PaperTitle id="my-appeals">게시중단된 내 커버</PaperTitle>
          {pendingAppeals.map((r) => (
            <AppealBox key={r.id} report={r} label={`${songById(songs, myCovers.find((c) => c.id === r.target.id)?.songId)?.title ?? "곡"} 커버`} onDone={remote.reload} />
          ))}
        </Paper>
      )}
      <Tabs<MyTab>
        label="MY 메뉴"
        value={tab}
        onChange={setTab}
        items={[
          { key: "songs", label: `등록곡 ${mySongs.length}` },
          { key: "covers", label: `참여작 ${myCovers.length}` },
          { key: "challenges", label: `챌린지 ${myChallenges.length}` },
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
                  <RowLink href={`/my/songs/${s.id}`} testId={`my-song-${s.number}`}>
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
                    <RowLink href={s && isPublic(s) ? `/songs/${c.songId}` : "/my"}>
                      <span className="font-retro w-[60px] shrink-0 text-[20px]">{s?.number ?? "---"}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-extrabold">{s?.title ?? "지금은 볼 수 없는 곡"}</span>
                        <span className="block text-[14px] text-muted-blue">
                          {PLATFORM_LABEL[c.platform]}, {formatDate(c.createdAt)}
                          {c.challengeId ? ", 챌린지 참여작" : ""}
                          {c.status !== "valid" ? `, ${COVER_STATUS_LABEL[c.status]}` : ""}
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
      {tab === "challenges" && (
        <BluePanel title="내가 연 챌린지" count={myChallenges.length} id="my-challenges" action={<Link href="/challenges/new" className="chip">챌린지 만들기</Link>}>
          {myChallenges.length === 0 ? (
            <EmptyState>아직 연 챌린지가 없어요.</EmptyState>
          ) : (
            <ul className="divide-y divide-blue-line">
              {myChallenges.map((c: Challenge) => (
                <li key={c.id}>
                  <RowLink href={`/challenges/${c.id}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-extrabold">{c.title}</span>
                      <span className="block text-[14px] text-muted-blue">
                        {songById(songs, c.songId)?.title}, {formatDate(c.deadline)} 마감
                      </span>
                    </span>
                    <StatusPill status={c.status} />
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </BluePanel>
      )}
      {tab === "queue" && (
        <BluePanel title="예약한 곡" count={queue.length} id="my-queue">
          <p className="mb-2 text-[14px] text-muted-blue">나중에 부를 곡 목록이에요. 일정 예약이나 결제가 아니에요. 계정에 저장돼요.</p>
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
          <p className="field-hint">모든 등록곡에는 서버가 기록한 해시와 등록시각(기본 기록)이 있어요. TEST 증명서는 결제·외부 타임스탬프 연동 전 시험용이에요.</p>
          <ul className="divide-y divide-silver-lo">
            {d.proofs.map((p) => (
              <li key={p.id} className="py-3 text-[14px]" data-testid={`proof-${p.id}`}>
                <p className="text-[16px] font-bold">
                  {songById(songs, p.songId)?.title} <span className="tag-demo ml-1">TEST 증명서</span>
                </p>
                <p className="break-all font-mono text-[12px]">{p.sha256}</p>
                <p className="text-muted-silver">
                  {formatUtc(p.registeredAt)}, {p.note}
                </p>
              </li>
            ))}
            {mySongs.map((s) => (
              <li key={s.id} className="py-3 text-[14px]">
                <p className="text-[16px] font-bold">
                  {s.title} <span className="ml-1 text-muted-silver">기본 기록</span>
                </p>
                <p className="break-all font-mono text-[12px]">{s.integrity.sha256}</p>
                <p className="text-muted-silver">
                  {formatUtc(s.integrity.registeredAt)} ({CLOCK_LABEL[s.integrity.clock]})
                </p>
              </li>
            ))}
          </ul>
          <Link href="/proof" className="btn-key mt-3">
            등록시점 증명 화면
          </Link>
        </Paper>
      )}

      <div className="mt-6 max-w-[320px]">
        <LogoutButton />
        <Link href="/my/withdraw" className="mt-2 inline-flex min-h-[44px] items-center text-[15px] font-semibold text-blue underline underline-offset-4" data-testid="to-withdraw">
          회원 탈퇴
        </Link>
        <p className="flex gap-4 text-[15px]">
          <Link href="/legal/terms" className="inline-flex min-h-[44px] items-center font-semibold text-blue underline underline-offset-4">
            이용약관
          </Link>
          <Link href="/legal/privacy" className="inline-flex min-h-[44px] items-center font-semibold text-blue underline underline-offset-4">
            개인정보 안내
          </Link>
        </p>
      </div>
    </PageScreen>
  );
}

const COVER_STATUS_LABEL: Record<Cover["status"], string> = { valid: "공개", reported: "신고 검토 중", removed: "게시중단" };

function ProfileEdit({ me }: { me: Me }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: me.name, bio: me.bio });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <div className="-mt-1 mb-3 flex flex-wrap gap-x-4">
        <Link href={`/profile/${me.handle}`} className="min-h-[44px] py-2.5 text-[15px] font-semibold text-blue underline underline-offset-4">
          내 공개 프로필
        </Link>
        <button type="button" className="min-h-[44px] text-[15px] font-semibold text-blue underline underline-offset-4" onClick={() => setOpen(true)} data-testid="profile-edit-open">
          프로필 수정
        </button>
      </div>
    );
  }
  return (
    <Paper
      as="form"
      noValidate
      onSubmit={async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        try {
          const u = await apiFetch<User>("/api/me/profile", { method: "PATCH", json: { name: f.name, bio: f.bio } });
          useStore.setState((s) => ({ me: s.me ? { ...s.me, name: u.name, bio: u.bio } : s.me, users: { ...s.users, [u.id]: u } }));
          setOpen(false);
          setErr("");
        } catch (e2) {
          setErr(msgOf(e2));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor={`${uid}-name`} className="field-label">
        이름
      </label>
      <input id={`${uid}-name`} className="input" maxLength={20} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label htmlFor={`${uid}-bio`} className="field-label mt-3">
        소개
      </label>
      <textarea id={`${uid}-bio`} className="input" maxLength={200} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />
      {err && (
        <p className="field-error" role="alert">
          {err}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="submit" className="btn-cta" disabled={busy}>
          저장
        </button>
        <button type="button" className="btn-key" onClick={() => setOpen(false)}>
          취소
        </button>
      </div>
    </Paper>
  );
}

/** 게시중단에 대한 당사자 소명 */
function AppealBox({ report, label, onDone }: { report: Report; label: string; onDone: () => void }) {
  const uid = useId();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (report.status === "appealed") {
    return (
      <p className="text-[15px]" data-testid="appeal-sent">
        {label}: 소명을 보냈어요. 운영자가 다시 검토하고 있어요.
      </p>
    );
  }
  if (report.status !== "taken-down") return null;
  return (
    <form
      className="mt-2 border-t border-silver-lo pt-3"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await apiFetch(`/api/reports/${report.id}/appeal`, { json: { text } });
          setErr("");
          onDone();
        } catch (e2) {
          setErr(msgOf(e2));
        } finally {
          setBusy(false);
        }
      }}
      data-testid="appeal-form"
    >
      <label htmlFor={`${uid}-appeal`} className="field-label">
        {label} 소명하기
      </label>
      <textarea id={`${uid}-appeal`} className="input" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${uid}-appeal-err`} data-testid="appeal-text" />
      <p className="field-hint">게시중단에 이의가 있으면 근거를 적어 주세요. 운영자가 다시 검토해 결과를 알려 드려요.</p>
      <p id={`${uid}-appeal-err`} className="field-error" role="alert">
        {err}
      </p>
      <button type="submit" className="btn-cta mt-2" disabled={busy} data-testid="appeal-submit">
        소명 제출
      </button>
    </form>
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
  const me = useStore((s) => s.me);
  const merge = useStore((s) => s.merge);
  const uid = useId();
  const [form, setForm] = useState<null | { aiTool: string; aiPlan: string; licenseNote: string; reason: string }>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // 서버가 소유자인지 확인한다. 남의 곡이면 404/403 → '없음'으로 보여 준다
  const remote = useRemote<Required<Bundle> & { reports: Report[] }>(me ? `/api/me/songs/${id}` : null, { merge: (d) => d });
  const cached = useStore((s) => s.songs.find((x) => x.id === id));

  if (!hydrated) return <LoadingScreen />;
  if (!me) {
    return (
      <PageScreen title="내 곡 관리" meta="내가 등록한 곡의 공개 상태와 권리 확인 결과를 볼 수 있어요.">
        <LoginRequired next={`/my/songs/${id}`}>내 곡을 관리하려면 로그인하세요.</LoginRequired>
      </PageScreen>
    );
  }
  if (remote.status === "loading") return <LoadingScreen />;
  // 서버가 소유자임을 확인한 뒤(remote ok)에는 수정 결과가 반영되는 전역 캐시의 값을 쓴다
  const song = remote.status === "ok" ? (cached ?? remote.data?.songs.find((s) => s.id === id)) : undefined;
  if (!song || song.creatorId !== me.id) return <NotFoundScreen>내가 등록한 곡이 아니거나 없는 곡이에요.</NotFoundScreen>;

  const hidden = hiddenReason(song);
  const lastReject = [...song.rightsLog].reverse().find((l) => l.to === "rejected");
  const reports = remote.data?.reports ?? [];
  // 게시중단·소명 중인 신고 전부(하나만 해소돼도 나머지가 남으면 비공개 유지 — 검수 P2-01)
  const sanctionReports = reports.filter((r) => r.status === "taken-down" || r.status === "appealed");
  const canResubmit = song.rightsStatus === "rejected" || song.rightsStatus === "pending";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || busy) return;
    const er: Record<string, string> = {};
    if (song.rights.origin === "ai" && !form.aiTool.trim()) er.aiTool = "사용한 AI 도구 이름을 입력하세요.";
    if (song.rights.origin === "ai" && !form.aiPlan.trim()) er.aiPlan = "생성 당시 플랜을 입력하세요.";
    if (!form.licenseNote.trim()) er.licenseNote = "권리 진술을 입력하세요.";
    if (!form.reason.trim()) er.reason = "무엇을 보완했는지 적어 주세요. 운영자가 확인할 때 봐요.";
    setErrors(er);
    const first = Object.keys(er)[0];
    if (first) return document.getElementById(`${uid}-${first}`)?.focus();
    setBusy(true);
    try {
      const updated = await apiFetch<Song>(`/api/songs/${song.id}/rights`, {
        json: {
          origin: song.rights.origin,
          aiTool: form.aiTool.trim(),
          aiPlan: form.aiPlan.trim(),
          licenseNote: form.licenseNote.trim(),
          reason: `보완 제출: ${form.reason.trim().slice(0, 290)}`,
        },
      });
      merge({ songs: [updated] });
      remote.reload();
      setForm(null);
      setMsg("보완 내용을 제출했어요. 운영자가 다시 확인할 때까지 비공개예요.");
    } catch (err) {
      const fe = err instanceof ApiClientError ? err.fields : {};
      setErrors(Object.keys(fe).length ? fe : { reason: msgOf(err) });
    } finally {
      setBusy(false);
    }
  };

  const field = (k: "aiTool" | "aiPlan" | "licenseNote" | "reason", label: string, multiline = false) => (
    <div className="mb-3">
      <label htmlFor={`${uid}-${k}`} className="field-label">
        {label}
      </label>
      {multiline ? (
        <textarea id={`${uid}-${k}`} className="input" maxLength={1000} value={form![k]} onChange={(e) => setForm({ ...form!, [k]: e.target.value })} aria-invalid={!!errors[k]} aria-describedby={`${uid}-${k}-err`} data-testid={`fix-${k}`} />
      ) : (
        <input id={`${uid}-${k}`} className="input" maxLength={k === "aiTool" ? 60 : 80} value={form![k]} onChange={(e) => setForm({ ...form!, [k]: e.target.value })} aria-invalid={!!errors[k]} aria-describedby={`${uid}-${k}-err`} data-testid={`fix-${k}`} />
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
              <>
                <p className="text-[16px]" data-testid="my-song-reason">
                  {sanctionReports.length > 0 ? `신고 처리 결과 게시중단됐어요.` : "운영 정책에 따라 게시중단됐어요."} 아래 처리가 모두 해소돼야 다시 공개돼요.
                </p>
                <ul className="mt-2 space-y-1.5 text-[15px]" data-testid="my-song-sanctions">
                  {song.sanctions?.adminHidden && <li>운영자 직접 숨김: 운영자가 해제해야 공개돼요.</li>}
                  {sanctionReports.map((r) => (
                    <li key={r.id}>
                      신고({r.reason}): {r.status === "appealed" ? "소명 검토 중" : "게시중단, 소명할 수 있어요"}
                    </li>
                  ))}
                </ul>
                {sanctionReports
                  .filter((r) => r.status === "taken-down")
                  .map((r) => (
                    <AppealBox key={r.id} report={r} label={`이 곡(신고: ${r.reason})`} onDone={remote.reload} />
                  ))}
              </>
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
            {song.duplicateWarning && (
              <p className="mt-2 text-[14px] text-muted-silver" data-testid="my-song-dup">
                같은 파일이 먼저 등록돼 있어 운영자 검토 대상이에요. 권리 판정은 아니에요.
              </p>
            )}
          </Paper>

          <SongSettings song={song} />
          <LyricsEdit song={song} />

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
                    <button type="submit" className="btn-cta" disabled={busy} data-testid="fix-submit">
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
                {formatUtc(song.integrity.registeredAt)} ({CLOCK_LABEL[song.integrity.clock]})
              </dd>
            </dl>
            <p className="field-hint">서버가 파일을 받은 시점의 기록이에요. 법적 저작권 등록이나 소유권 보증이 아니에요.</p>
          </Paper>
        </div>
      </div>
      <Link href="/my" className="btn-key">
        MY로 돌아가기
      </Link>
    </PageScreen>
  );
}

/** 커버 모집 여부와 MR 등록·교체(소유자, 권리 확인 전까지. D-53) */
function SongSettings({ song }: { song: Song }) {
  const merge = useStore((s) => s.merge);
  const uid = useId();
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // 누른 즉시 체크 상태를 바꾸고(낙관적 반영), 실패하면 서버 값으로 되돌린다
  const [optimistic, setOptimistic] = useState<{ for: string; open: boolean } | null>(null);
  if (song.moderationStatus === "taken-down") return null;
  const open = optimistic && optimistic.for === song.coverPolicy ? optimistic.open : song.coverPolicy === "open";
  const run = async (fn: () => Promise<Song>, ok: string) => {
    setBusy(true);
    try {
      merge({ songs: [await fn()] });
      setMsg({ kind: "ok", text: ok });
    } catch (e) {
      setMsg({ kind: "err", text: msgOf(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Paper aria-labelledby={`${uid}-settings`}>
      <PaperTitle id={`${uid}-settings`}>커버 모집과 MR</PaperTitle>
      <label className="flex min-h-[44px] items-center gap-3 text-[15px] font-semibold">
        <input
          type="checkbox"
          className="h-6 w-6 accent-[var(--c-red)]"
          checked={open}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.checked;
            setOptimistic({ for: song.coverPolicy, open: next });
            void run(
              () => apiFetch<Song>(`/api/songs/${song.id}`, { method: "PATCH", json: { coverPolicy: next ? "open" : "closed" } }),
              next ? "커버 모집을 열었어요." : "커버 모집을 마감했어요.",
            ).finally(() => setOptimistic(null));
          }}
          data-testid="cover-policy"
        />
        SNS 커버를 받을게요
      </label>
      {/* 한 번이라도 권리 확인된 곡은 MR이 영구 고정(D-53). 권리 상태가 아니라 서버의 mrLocked로 판단한다 */}
      {(song.mrLocked ?? song.rightsStatus === "confirmed") && (song.mrUrl || song.rightsStatus === "confirmed") ? (
        <p className="field-hint mt-3" data-testid="mr-locked">
          권리 확인을 받아 MR이 고정됐어요. 다른 MR이 필요하면 새 곡으로 등록해 주세요.
        </p>
      ) : (
        <>
          <label htmlFor={`${uid}-mr`} className="field-label mt-3">
            {song.mrUrl ? "MR 교체" : "MR 등록 (필수)"}
          </label>
          <input
            id={`${uid}-mr`}
            ref={fileRef}
            type="file"
            accept=".mp3,.wav,.m4a,.flac,.ogg"
            className="input py-2.5"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const fd = new FormData();
              fd.set("mr", file);
              void run(() => apiFetch<Song>(`/api/songs/${song.id}/mr`, { form: fd }), song.mrUrl ? "MR을 바꿨어요." : "MR을 등록했어요.").finally(() => {
                if (fileRef.current) fileRef.current.value = "";
              });
            }}
            data-testid="mr-file"
          />
          <p className="field-hint">
            MP3, WAV, M4A, FLAC, OGG. 30MB 이하. 서버가 실제 음원인지 검사해요. {song.mrUrl ? "권리 확인을 받으면 MR은 바꿀 수 없어요." : "MR이 있어야 권리 확인을 받을 수 있어요."}
          </p>
        </>
      )}
      {msg && (
        <p role={msg.kind === "err" ? "alert" : "status"} className={msg.kind === "err" ? "field-error" : "field-hint font-semibold text-ok"} data-testid="song-settings-msg">
          {msg.text}
        </p>
      )}
    </Paper>
  );
}

/** 가사 수정(소유자). 제목·파일은 등록 기록과 묶여 있어 바꾸지 않는다 */
function LyricsEdit({ song }: { song: Song }) {
  const merge = useStore((s) => s.merge);
  const uid = useId();
  const [form, setForm] = useState<null | { lyricLine: string; lyrics: string }>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (song.moderationStatus === "taken-down") return null;
  return (
    <Paper aria-labelledby={`${uid}-lyrics`}>
      <PaperTitle id={`${uid}-lyrics`}>가사</PaperTitle>
      {form ? (
        <form
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.lyrics.trim()) {
              setErr({ lyrics: "가사를 입력하세요." });
              document.getElementById(`${uid}-ly`)?.focus();
              return;
            }
            setBusy(true);
            try {
              merge({ songs: [await apiFetch<Song>(`/api/songs/${song.id}`, { method: "PATCH", json: { lyricLine: form.lyricLine.trim(), lyrics: form.lyrics.trim() } })] });
              setForm(null);
              setErr({});
              setMsg("가사를 고쳤어요.");
            } catch (e2) {
              const fe = e2 instanceof ApiClientError ? e2.fields : {};
              setErr(Object.keys(fe).length ? fe : { lyrics: msgOf(e2) });
            } finally {
              setBusy(false);
            }
          }}
          data-testid="lyrics-form"
        >
          <label htmlFor={`${uid}-ll`} className="field-label">
            대표 가사 한 줄
          </label>
          <input id={`${uid}-ll`} className="input" maxLength={60} value={form.lyricLine} onChange={(e) => setForm({ ...form, lyricLine: e.target.value })} aria-describedby={`${uid}-ll-err`} />
          <p id={`${uid}-ll-err`} className="field-error" role="alert">
            {err.lyricLine}
          </p>
          <label htmlFor={`${uid}-ly`} className="field-label">
            전체 가사
          </label>
          <textarea id={`${uid}-ly`} className="input min-h-[160px]" maxLength={5000} value={form.lyrics} onChange={(e) => setForm({ ...form, lyrics: e.target.value })} aria-invalid={!!err.lyrics} aria-describedby={`${uid}-ly-err`} data-testid="lyrics-text" />
          <p id={`${uid}-ly-err`} className="field-error" role="alert">
            {err.lyrics}
          </p>
          <div className="flex gap-2">
            <button type="submit" className="btn-cta" disabled={busy} data-testid="lyrics-save">
              저장
            </button>
            <button type="button" className="btn-key" onClick={() => { setForm(null); setErr({}); }}>
              취소
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="line-clamp-3 whitespace-pre-line text-[15px]">{song.lyrics}</p>
          {msg && (
            <p role="status" className="field-hint font-semibold text-ok">
              {msg}
            </p>
          )}
          <button type="button" className="btn-key mt-3 w-full" onClick={() => { setMsg(""); setForm({ lyricLine: song.lyricLine, lyrics: song.lyrics }); }} data-testid="lyrics-open">
            가사 고치기
          </button>
        </>
      )}
    </Paper>
  );
}

/* ---------- 프로필 ---------- */
interface ProfileData {
  user: User;
  songs: Song[];
  covers: Cover[];
  users: User[];
}

export function ProfileView({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const remote = useRemote<ProfileData>(`/api/users/${encodeURIComponent(handle)}`, { merge: (d) => ({ songs: d.songs, covers: d.covers, users: d.users }) });
  if (remote.status === "loading") return <LoadingScreen />;
  if (remote.status !== "ok" || !remote.data) return <NotFoundScreen>없는 프로필이에요.</NotFoundScreen>;
  const { user, songs, covers } = remote.data;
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
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const notices = useStore((s) => s.notices);
  const markRead = useStore((s) => s.markNoticesRead);
  // 들어온 순간 읽지 않았던 알림은 이번 화면에서 '새 알림'으로 표시한다
  const [snapshot, setSnapshot] = useState<Set<string> | null>(null);
  if (me && snapshot === null) setSnapshot(new Set(notices.filter((n) => !n.read).map((n) => n.id)));
  useEffect(() => {
    if (snapshot?.size) void markRead([...snapshot]).catch(() => undefined);
  }, [snapshot, markRead]);

  if (!hydrated) return <LoadingScreen />;
  if (!me) {
    return (
      <PageScreen title="알림">
        <LoginRequired next="/notifications">알림을 보려면 로그인하세요.</LoginRequired>
      </PageScreen>
    );
  }
  return (
    <PageScreen title="알림">
      <BluePanel title="최근 알림" count={notices.length} id="nt">
        {notices.length === 0 ? (
          <EmptyState>아직 알림이 없어요. 내 곡에 커버가 등록되거나 처리 결과가 나오면 여기에 알려 드려요.</EmptyState>
        ) : (
          <ul className="divide-y divide-blue-line">
            {notices.map((n) => (
              <li key={n.id}>
                <RowLink href={n.href}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold">
                      {snapshot?.has(n.id) && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-yellow align-middle" aria-label="새 알림" />}
                      {n.text}
                    </span>
                    <span className="block text-[13px] text-muted-blue">{formatDate(n.createdAt)}</span>
                  </span>
                </RowLink>
              </li>
            ))}
          </ul>
        )}
      </BluePanel>
    </PageScreen>
  );
}

