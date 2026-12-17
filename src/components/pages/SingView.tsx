"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { use, useId, useLayoutEffect, useRef, useState } from "react";
import { checkChallengeEntry, formatKstDateTime, hiddenReason, HIDDEN_REASON_LABEL, isAcceptingEntries, SNS_ALLOWED_LABEL, validateSnsUrl, voiceCount } from "@/lib/domain";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useNow } from "@/lib/useNow";
import { useRemote } from "@/lib/useRemote";
import { songById, useStore, useUser, type Bundle } from "@/lib/store";
import type { Cover } from "@/lib/types";
import { NotFoundScreen } from "../NotFoundScreen";
import { LoadingScreen, LoginRequired, PageScreen, Paper, PaperTitle } from "../ui";

export function SingView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const challenges = useStore((s) => s.challenges);
  const merge = useStore((s) => s.merge);
  const me = useStore((s) => s.me);
  const remote = useRemote<Bundle>(`/api/songs/${id}`, { merge: (d) => d });
  const [busy, setBusy] = useState(false);
  const search = useSearchParams();
  // 챌린지 화면에서 들어오면 ?challenge=ID. 새로고침·직접 진입에서도 같은 맥락을 유지한다.
  const requested = search.get("challenge") ?? "";
  // 비제어 입력: 화면에 보이는 값을 그대로 제출한다. 느린 기기(WebKit)에서 초기 렌더와 겹친 입력 이벤트가 유실되면
  // 제어 입력은 React가 빈 값으로 되돌려 붙여 넣은 주소가 사라졌다(Phase 3 부하 검사)
  const urlInput = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  // 사용자가 직접 고른 값. 어떤 진입 링크(requested)에 대한 선택인지 함께 저장한다.
  const [picked, setPicked] = useState<{ for: string; value: string } | null>(null);
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<{ url?: string; agree?: string; challenge?: string }>({});
  const [done, setDone] = useState<null | { first: boolean; challengeTitle: string | null }>(null);
  const [copied, setCopied] = useState(false);
  const uid = useId();
  const now = useNow();

  // 숨겨 보존된 뒤 다시 들어오면 완료 화면이 아니라 새 등록 화면부터 보여 준다
  useLayoutEffect(() => () => setDone(null), []);

  const song = songById(songs, id);
  const hidden = song ? hiddenReason(song) : null;
  const creator = useUser(song?.creatorId);
  if (!song && remote.status === "loading") return <LoadingScreen />;
  if (!song || hidden || song.unavailable || remote.status === "not-found") {
    return <NotFoundScreen>{hidden ? HIDDEN_REASON_LABEL[hidden] : "없는 곡이거나 공개되지 않은 곡이에요."}</NotFoundScreen>;
  }

  const credit = `원곡: ${song.title} (${creator?.name} 작곡) | SINGIT ${song.number}번 곡`;
  const openChallenges = challenges.filter((c) => c.songId === song.id && isAcceptingEntries(c, now));
  const voices = voiceCount(song.id, covers);
  const requestCheck = requested ? checkChallengeEntry(challenges, requested, song.id, now) : null;
  // 진입 링크가 유효하면 그 챌린지를 기본 선택. 무효면 아무것도 고르지 않은 상태로 두고 사용자가 직접 정하게 한다.
  const UNSET = "__unset__";
  const defaultChoice = requestCheck ? (requestCheck.ok ? requested : UNSET) : "";
  const challengeId = picked && picked.for === requested ? picked.value : defaultChoice;

  if (song.coverPolicy === "closed") {
    return (
      <PageScreen eyebrow={<span className="font-retro">{song.number}번 곡</span>} title={song.title} meta="이 곡은 지금 커버를 받지 않아요.">
        <Paper>
          <p className="text-[16px]">창작자가 커버 모집을 마감했어요. 다른 곡을 찾아보세요.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/explore?status=waiting-first" className="btn-cta">
              첫 커버 대기 곡 보기
            </Link>
            <Link href={`/songs/${song.id}`} className="btn-key">
              곡 정보
            </Link>
          </div>
        </Paper>
      </PageScreen>
    );
  }

  if (done) {
    return (
      <PageScreen eyebrow={<span className="font-retro">{song.number}번 곡</span>} title="커버를 등록했어요" meta={done.first ? `${song.title}의 첫 목소리로 기록됐어요.` : `${song.title}의 목소리가 ${voices}개가 됐어요.`}>
        <div role="status" className="sr-only">
          커버를 등록했어요.
        </div>
        <Paper>
          {done.challengeTitle ? (
            <p className="mb-2 text-[16px] font-bold" data-testid="joined-challenge">
              &lsquo;{done.challengeTitle}&rsquo; 챌린지 참여작으로 등록했어요. 마감 뒤 창작자가 참여작을 보고 선정해요.
            </p>
          ) : (
            <p className="mb-2 text-[16px]">챌린지 없이 곡 커버로 등록했어요.</p>
          )}
          <p className="text-[15px] text-muted-silver">창작자에게 알림이 가요. 영상은 내 SNS에 그대로 있고, SINGIT은 링크만 보여 줘요.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/songs/${song.id}`} className="btn-cta" data-testid="go-song">
              곡 정보에서 확인
            </Link>
            <Link href="/" className="btn-key">
              홈으로
            </Link>
          </div>
        </Paper>
      </PageScreen>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const check = validateSnsUrl(urlInput.current?.value ?? "");
    const next: typeof errors = {};
    if (!check.ok) next.url = check.error;
    else if (covers.some((c) => c.songId === song.id && c.url === check.normalized)) next.url = "이미 이 곡에 등록된 영상 주소예요.";
    if (!agree) next.agree = "확인 항목에 동의해야 등록할 수 있어요.";
    // 제출 직전 최신 상태로 챌린지를 다시 검사한다(그 사이 마감·취소될 수 있음)
    let joined: { id: string; title: string } | null = null;
    if (challengeId === UNSET) next.challenge = "챌린지에 참여할지 골라 주세요. 참여할 수 없는 챌린지라면 '챌린지 없이 등록'을 고르면 돼요.";
    else if (challengeId) {
      const latest = useStore.getState().challenges;
      const r = checkChallengeEntry(latest, challengeId, song.id, Date.now());
      if (!r.ok) next.challenge = `${r.error} 다른 챌린지를 고르거나 '챌린지 없이 등록'을 고르세요.`;
      else joined = { id: r.challenge.id, title: r.challenge.title };
    }
    setErrors(next);
    if (Object.keys(next).length || !check.ok) {
      const firstField = next.url ? "url" : next.challenge ? "ch" : "agree";
      document.getElementById(`${uid}-${firstField}`)?.focus();
      return;
    }
    const first = voices === 0;
    setBusy(true);
    try {
      // 서버가 주소 형식·중복·챌린지 상태(서버 시각)를 다시 검사한다
      const cover = await apiFetch<Cover>("/api/covers", {
        // agree: 체크박스 값을 그대로 보낸다(서버가 true만 받는다). agreedTerms: 화면에 보여 준 커버 조건 — 그 사이 바뀌었으면 서버가 거부
        json: { songId: song.id, url: check.normalized, note: note.trim().slice(0, 200), challengeId: joined?.id ?? null, agree, agreedTerms: song.rights.coverTerms },
      });
      merge({ covers: [cover] });
      setDone({ first, challengeTitle: joined?.title ?? null });
      window.scrollTo({ top: 0 });
    } catch (err) {
      const f = err instanceof ApiClientError ? err.fields : {};
      const msg = err instanceof ApiClientError ? err.message : "잠시 후 다시 시도해 주세요.";
      if (f.agree) {
        setErrors({ agree: f.agree });
        if (err instanceof ApiClientError && err.code === "TERMS_CHANGED") {
          setAgree(false);
          remote.reload();
        }
        document.getElementById(`${uid}-agree`)?.focus();
      } else if (f.challengeId) {
        setErrors({ challenge: `${f.challengeId} 다른 챌린지를 고르거나 '챌린지 없이 등록'을 고르세요.` });
        remote.reload();
        document.getElementById(`${uid}-ch`)?.focus();
      } else {
        setErrors({ url: f.url ?? msg });
        document.getElementById(`${uid}-url`)?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageScreen eyebrow={<span className="font-retro">{song.number}번 곡</span>} title={`${song.title} 부르기`} meta={`${creator?.name} 작곡, ${song.genre}. 내 SNS에 올린 영상 주소를 등록해요.`}>
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        <div>
          <Paper aria-labelledby="steps-heading">
            <PaperTitle id="steps-heading">참여 방법</PaperTitle>
            <ol className="space-y-4 text-[16px]">
              <li className="flex gap-3">
                <span className="font-retro flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue text-[16px] text-white">1</span>
                <span>
                  원곡과 MR을 듣고 연습해요.{" "}
                  <Link href={`/songs/${song.id}`} className="font-semibold text-blue underline underline-offset-4">
                    곡 정보에서 듣기
                  </Link>
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-retro flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue text-[16px] text-white">2</span>
                <span>
                  실제 내 목소리로 부른 영상을 내 SNS({SNS_ALLOWED_LABEL})에 올려요. 설명란에 아래 크레딧을 붙여 주세요.
                  <span className="mt-2 flex items-stretch gap-2">
                    <code className="min-w-0 flex-1 break-all rounded border border-ink bg-paper px-2 py-1.5 text-[14px]">{credit}</code>
                    <button
                      type="button"
                      className="btn-key min-h-[44px] px-3 text-[14px]"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(credit);
                          setCopied(true);
                        } catch {
                          setCopied(false);
                        }
                      }}
                    >
                      {copied ? "복사됨" : "복사"}
                    </button>
                  </span>
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-retro flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue text-[16px] text-white">3</span>
                <span>영상 주소를 여기에 등록하면 창작자가 확인해요.</span>
              </li>
            </ol>
          </Paper>
          <Paper aria-labelledby="terms-heading">
            <PaperTitle id="terms-heading">이 곡의 커버 조건</PaperTitle>
            <p className="text-[15px]">{song.rights.coverTerms}</p>
            <p className="field-hint">원곡 권리는 창작자에게, 내가 부른 노래의 실연 권리는 나에게 있어요. 영상은 내 SNS에만 올라가고 SINGIT은 링크만 보여 줘요.</p>
          </Paper>
        </div>

        <Paper as="form" onSubmit={submit} noValidate aria-labelledby="form-heading">
          <PaperTitle id="form-heading">영상 주소 등록</PaperTitle>
          {!me && <LoginRequired next={`/songs/${song.id}/sing${requested ? `?challenge=${encodeURIComponent(requested)}` : ""}`}>커버를 등록하려면 로그인하세요.</LoginRequired>}
          <label htmlFor={`${uid}-url`} className="field-label">
            SNS 영상 주소
          </label>
          <input
            id={`${uid}-url`}
            type="url"
            inputMode="url"
            className="input"
            placeholder="https://www.youtube.com/watch?v=…"
            ref={urlInput}
            defaultValue=""
            aria-invalid={!!errors.url}
            aria-describedby={`${uid}-url-hint ${uid}-url-err`}
            autoComplete="off"
            data-testid="sns-url"
          />
          <p id={`${uid}-url-hint`} className="field-hint">
            {SNS_ALLOWED_LABEL}에 올린 영상 하나의 https 주소만 받아요(채널·프로필·재생목록 주소는 안 돼요). 주소 형식만 확인하고, 영상이 실제로 있는지는 확인하지 않아요.
          </p>
          <p id={`${uid}-url-err`} className="field-error" role="alert">
            {errors.url}
          </p>

          {requestCheck && !requestCheck.ok && (
            <p role="alert" className="mt-4 rounded-md border-[1.5px] border-danger-ink bg-white px-3 py-2 text-[15px] font-semibold text-danger-ink" data-testid="challenge-blocked">
              {requestCheck.error} 이 챌린지 참여작으로는 등록할 수 없어요.
            </p>
          )}
          {(openChallenges.length > 0 || (requestCheck && !requestCheck.ok)) && (
            <div className="mt-4">
              <label htmlFor={`${uid}-ch`} className="field-label">
                챌린지 참여 (선택)
              </label>
              <select
                id={`${uid}-ch`}
                className="input"
                value={challengeId}
                onChange={(e) => setPicked({ for: requested, value: e.target.value })}
                aria-invalid={!!errors.challenge}
                aria-describedby={`${uid}-ch-hint ${uid}-ch-err`}
                data-testid="challenge-select"
              >
                {challengeId === UNSET && <option value={UNSET}>참여 여부를 골라 주세요</option>}
                <option value="">챌린지 없이 등록</option>
                {openChallenges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({formatKstDateTime(c.deadline)} 마감)
                  </option>
                ))}
              </select>
              <p id={`${uid}-ch-hint`} className="field-hint">
                챌린지는 창작자가 연 선택 기능이에요. 참여하지 않아도 곡 커버로 등록돼요.
              </p>
              <p id={`${uid}-ch-err`} className="field-error" role="alert">
                {errors.challenge}
              </p>
            </div>
          )}

          <label htmlFor={`${uid}-note`} className="field-label mt-4">
            창작자에게 한마디 (선택)
          </label>
          <input id={`${uid}-note`} className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />

          <label className="mt-4 flex items-start gap-3 text-[15px]">
            <input
              id={`${uid}-agree`}
              type="checkbox"
              className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--c-red)]"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
              aria-invalid={!!errors.agree}
              aria-describedby={`${uid}-agree-err`}
              data-testid="agree"
            />
            <span>제 목소리로 직접 부른 영상이고, 위 커버 조건과 크레딧 표기를 지켰어요.</span>
          </label>
          <p id={`${uid}-agree-err`} className="field-error" role="alert">
            {errors.agree}
          </p>

          <button type="submit" className="btn-cta mt-4 w-full" disabled={busy || !me} data-testid="submit-cover">
            {busy ? "등록하는 중…" : "커버 등록"}
          </button>
        </Paper>
      </div>
    </PageScreen>
  );
}
