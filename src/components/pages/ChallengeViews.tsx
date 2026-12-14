"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useId, useState } from "react";
import {
  CHALLENGE_STATUS_LABEL,
  applyChallengeEdit,
  CHALLENGE_TRANSITIONS,
  deadlineToKstDate,
  editableFields,
  formatDate,
  formatKstDateTime,
  isAcceptingEntries,
  isPastDeadline,
  isPublic,
  kstDateToDeadline,
  PLATFORM_LABEL,
  transitionChallenge,
  type EditableField,
} from "@/lib/domain";
import { ApiClientError, apiFetch } from "@/lib/api";
import { songById, useStore, userById, useUser } from "@/lib/store";
import { eventNow, useNow } from "@/lib/useNow";
import { useRemote } from "@/lib/useRemote";
import type { Challenge, ChallengeStatus, Cover, User } from "@/lib/types";
import { NotFoundScreen } from "../NotFoundScreen";
import { COVER_LINK_NOTE, CoverVideoLink } from "../CoverVideoLink";
import { BluePanel, EmptyState, LoadingScreen, LoginRequired, PageScreen, Paper, PaperTitle, RowLink, StatusPill, Tabs } from "../ui";

const msgOf = (e: unknown) => (e instanceof ApiClientError ? e.message : "잠시 후 다시 시도해 주세요.");

const REWARD_DISCLAIMER = "보상은 창작자가 참여자에게 직접 제공해요. SINGIT은 보상금을 받거나 보관·지급·보증하지 않아요.";
const DEADLINE_RULE = "고른 날짜의 한국시간 23:59에 마감돼요. 마감 시각이 지나면 새 참여를 받지 않아요.";

/** 상태는 '참여 받는 중'이어도 마감 시각이 지났으면 그 사실을 함께 표시한다 */
function PastDeadlineNote({ ch }: { ch: Challenge }) {
  const now = useNow();
  if (!now || ch.status !== "open" || !isPastDeadline(ch, now)) return null;
  return <span className="rounded bg-white px-2 py-0.5 text-[13px] font-extrabold text-danger-ink" data-testid="past-deadline">기한 지남, 참여 불가</span>;
}

type ListFilter = "all" | ChallengeStatus;

export function ChallengeListView() {
  const challenges = useStore((s) => s.challenges);
  const songs = useStore((s) => s.songs);
  const meId = useStore((s) => s.me?.id);
  const hydrated = useStore((s) => s.hydrated);
  const [f, setF] = useState<ListFilter>("open");
  const list = challenges.filter((c) => (f === "all" ? c.status !== "draft" || c.ownerId === meId : c.status === f));

  return (
    <PageScreen
      title="챌린지"
      back={false}
      meta="창작자가 원할 때만 여는 선택 기능이에요. 챌린지 없이도 곡의 커버를 받을 수 있어요."
      aside={
        <Link href="/challenges/new" className="inline-flex min-h-[40px] items-center rounded-lg bg-red px-3 text-[15px] font-bold text-white hover:bg-[#c4161f]">
          챌린지 만들기
        </Link>
      }
      wide
    >
      <Tabs<ListFilter>
        label="챌린지 상태"
        value={f}
        onChange={setF}
        items={[
          { key: "open", label: "참여 받는 중" },
          { key: "closed", label: "선정 대기" },
          { key: "selected", label: "선정 완료" },
          { key: "all", label: "전체" },
        ]}
      />
      <BluePanel title={f === "all" ? "모든 챌린지" : CHALLENGE_STATUS_LABEL[f]} count={list.length} id="ch-list">
        {!hydrated ? (
          <EmptyState>불러오는 중…</EmptyState>
        ) : list.length === 0 ? (
          <EmptyState>이 상태의 챌린지가 없어요.</EmptyState>
        ) : (
          <ul className="divide-y divide-blue-line">
            {list.map((c) => {
              const s = songById(songs, c.songId);
              return (
                <li key={c.id}>
                  <RowLink href={`/challenges/${c.id}`} testId={`ch-row-${c.id}`}>
                    <span className="font-retro w-[60px] shrink-0 text-[20px]">{s?.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-extrabold leading-snug">{c.title}</span>
                      <span className="block text-[14px] text-muted-blue">
                        {s?.title}, {formatDate(c.deadline)} 마감{c.rewardOffer ? ", 창작자 보상 제안 있음" : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <StatusPill status={c.status} />
                      <PastDeadlineNote ch={c} />
                    </span>
                  </RowLink>
                </li>
              );
            })}
          </ul>
        )}
      </BluePanel>
    </PageScreen>
  );
}

export function ChallengeDetailView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const challenges = useStore((s) => s.challenges);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const merge = useStore((s) => s.merge);
  const me = useStore((s) => s.me);
  const remote = useRemote<{ challenge: Challenge; covers: Cover[]; users: User[] }>(`/api/challenges/${id}`, {
    merge: (d) => ({ challenges: [d.challenge], covers: d.covers, users: d.users }),
  });
  const ch = challenges.find((c) => c.id === id);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [edit, setEdit] = useState<null | { title: string; description: string; rewardOffer: string; deadline: string }>(null);
  const [editErrors, setEditErrors] = useState<Partial<Record<EditableField | "form", string>>>({});
  const uid = useId();
  const now = useNow();
  const [confirmCancel, setConfirmCancel] = useState(false);

  const owner = useUser(ch?.ownerId);
  if (!ch && remote.status === "loading") return <LoadingScreen />;
  if (!ch || remote.status === "not-found") return <NotFoundScreen>없는 챌린지예요.</NotFoundScreen>;
  const song = songById(songs, ch.songId);
  const isOwner = !!me && me.id === ch.ownerId;
  if (ch.status === "draft" && !isOwner) return <NotFoundScreen>아직 공개되지 않은 챌린지예요.</NotFoundScreen>;

  const entries = covers.filter((c) => c.challengeId === ch.id && c.status === "valid");
  const allowed = CHALLENGE_TRANSITIONS[ch.status];
  const fields = editableFields(ch.status);

  const accepting = isAcceptingEntries(ch, now);
  const joinHref = `/songs/${ch.songId}/sing?challenge=${encodeURIComponent(ch.id)}`;

  // 상태 전이·수정은 서버가 소유자·상태·마감(서버 시각) 규칙으로 검사한다
  const go = async (to: ChallengeStatus) => {
    if (busy) return;
    // 서버가 같은 도메인 규칙(서버 시각)으로 다시 검사한다. 화면에서 먼저 걸리는 경우는 요청 없이 바로 알린다
    const pre = transitionChallenge(ch, to, me?.id ?? "", { selectedCoverIds: picked, validCoverIds: entries.map((c) => c.id), now: eventNow() });
    if (!pre.ok) {
      setMsg({ kind: "err", text: pre.error });
      return;
    }
    setBusy(true);
    try {
      const next = await apiFetch<Challenge>(`/api/challenges/${ch.id}/transition`, { json: { to, ...(to === "selected" ? { selectedCoverIds: picked } : {}) } });
      merge({ challenges: [next] });
      setConfirmCancel(false);
      setMsg({ kind: "ok", text: `'${CHALLENGE_STATUS_LABEL[to]}' 상태로 바꿨어요.` });
    } catch (e) {
      setMsg({ kind: "err", text: msgOf(e) });
      remote.reload();
    } finally {
      setBusy(false);
    }
  };

  const ACTION_LABEL: Partial<Record<ChallengeStatus, string>> = { open: "공개하고 참여 받기", closed: "참여 마감", selected: "선정 확정", cancelled: "챌린지 취소" };

  return (
    <PageScreen
      eyebrow={
        <span className="flex flex-wrap items-center gap-2">
          <StatusPill status={ch.status} />
          <PastDeadlineNote ch={ch} />
          <span className="text-cream">{formatKstDateTime(ch.deadline)} 마감</span>
        </span>
      }
      title={ch.title}
      meta={
        <>
          <Link href={`/songs/${song?.id}`} className="underline underline-offset-4 hover:text-cream">
            <span className="font-retro">{song?.number}</span> {song?.title}
          </Link>
          , {owner?.name} 개최
        </>
      }
      wide
    >
      {msg && (
        <p role={msg.kind === "err" ? "alert" : "status"} className={`mb-3 rounded-md border-[1.5px] border-ink px-3 py-2 font-semibold ${msg.kind === "err" ? "bg-white text-danger-ink" : "bg-white text-ok"}`} data-testid="ch-msg">
          {msg.text}
        </p>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
        <div>
          <Paper aria-labelledby="ch-about">
            <PaperTitle id="ch-about">소개</PaperTitle>
            {edit ? (
              <form
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  // 화면에 보이는 필드만 보내고, 허용 여부·날짜 규칙은 서버가 같은 도메인 규칙으로 다시 검사한다
                  const input = {
                    title: fields.includes("title") ? edit.title : undefined,
                    description: fields.includes("description") ? edit.description : undefined,
                    rewardOffer: fields.includes("rewardOffer") ? edit.rewardOffer : undefined,
                    deadlineDate: fields.includes("deadline") ? edit.deadline : undefined,
                  };
                  const pre = applyChallengeEdit(ch, input, me?.id ?? "", eventNow());
                  if (!pre.ok) {
                    setEditErrors(pre.errors);
                    const first = (["title", "description", "rewardOffer", "deadline"] as const).find((k) => pre.errors[k]);
                    if (first) document.getElementById(`${uid}-ed-${first}`)?.focus();
                    else if (pre.errors.form) setMsg({ kind: "err", text: pre.errors.form });
                    return;
                  }
                  setBusy(true);
                  try {
                    const next = await apiFetch<Challenge>(`/api/challenges/${ch.id}`, { method: "PATCH", json: input });
                    merge({ challenges: [next] });
                    setEdit(null);
                    setEditErrors({});
                    setMsg({ kind: "ok", text: "수정했어요." });
                  } catch (err) {
                    const fe = (err instanceof ApiClientError ? err.fields : {}) as Partial<Record<EditableField | "form", string>>;
                    setEditErrors(fe);
                    const first = (["title", "description", "rewardOffer", "deadline"] as const).find((k) => fe[k]);
                    if (first) document.getElementById(`${uid}-ed-${first}`)?.focus();
                    else setMsg({ kind: "err", text: fe.form ?? msgOf(err) });
                  } finally {
                    setBusy(false);
                  }
                }}
                data-testid="ch-edit"
              >
                {fields.includes("title") && (
                  <EditField id={`${uid}-ed-title`} label="제목" error={editErrors.title}>
                    <input id={`${uid}-ed-title`} className="input" maxLength={60} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} aria-invalid={!!editErrors.title} aria-describedby={`${uid}-ed-title-err`} data-testid="ed-title" />
                  </EditField>
                )}
                <EditField id={`${uid}-ed-description`} label="설명" error={editErrors.description}>
                  <textarea id={`${uid}-ed-description`} className="input" maxLength={2000} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} data-testid="ed-desc" />
                </EditField>
                {fields.includes("rewardOffer") && (
                  <EditField id={`${uid}-ed-rewardOffer`} label="보상 제안 (선택)" error={editErrors.rewardOffer} hint={REWARD_DISCLAIMER}>
                    <input id={`${uid}-ed-rewardOffer`} className="input" maxLength={200} value={edit.rewardOffer} onChange={(e) => setEdit({ ...edit, rewardOffer: e.target.value })} aria-describedby={`${uid}-ed-rewardOffer-hint`} data-testid="ed-reward" />
                  </EditField>
                )}
                <EditField
                  id={`${uid}-ed-deadline`}
                  label={ch.status === "open" ? "마감일 (연장만 가능)" : "마감일"}
                  error={editErrors.deadline}
                  hint={DEADLINE_RULE}
                >
                  <input
                    id={`${uid}-ed-deadline`}
                    type="date"
                    className="input"
                    value={edit.deadline}
                    min={ch.status === "open" ? deadlineToKstDate(ch.deadline) : undefined}
                    onChange={(e) => setEdit({ ...edit, deadline: e.target.value })}
                    aria-invalid={!!editErrors.deadline}
                    aria-describedby={`${uid}-ed-deadline-hint ${uid}-ed-deadline-err`}
                    data-testid="ed-dl"
                  />
                </EditField>
                {ch.status === "open" && <p className="field-hint">참여를 받기 시작한 뒤에는 제목과 보상 제안을 바꿀 수 없어요.</p>}
                <div className="mt-3 flex gap-2">
                  <button type="submit" className="btn-cta" disabled={busy}>저장</button>
                  <button type="button" className="btn-key" onClick={() => { setEdit(null); setEditErrors({}); }}>취소</button>
                </div>
              </form>
            ) : (
              <>
                <p className="whitespace-pre-line text-[16px]">{ch.description}</p>
                {isOwner && fields.length > 0 && (
                  <button
                    type="button"
                    className="mt-3 min-h-[44px] font-semibold text-blue underline underline-offset-4"
                    onClick={() =>
                      setEdit({ title: ch.title, description: ch.description, rewardOffer: ch.rewardOffer ?? "", deadline: deadlineToKstDate(ch.deadline) })
                    }
                    data-testid="ch-edit-open"
                  >
                    {ch.status === "open" ? "설명·마감 연장 수정" : "수정"}
                  </button>
                )}
              </>
            )}
          </Paper>

          <BluePanel title="참여작" count={entries.length} id="ch-entries">
            {entries.length === 0 ? (
              <EmptyState
                action={
                  accepting &&
                  song &&
                  isPublic(song) && (
                    <Link href={joinHref} className="chip" data-testid="first-entry">
                      첫 참여작 올리기
                    </Link>
                  )
                }
              >
                아직 참여작이 없어요.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-blue-line" data-testid="entries">
                {entries.map((c) => {
                  const singer = userById(c.singerId);
                  const selected = ch.selectedCoverIds.includes(c.id);
                  const selectable = isOwner && ch.status === "closed";
                  return (
                    <li key={c.id} className="flex min-h-[56px] items-center gap-3 py-2.5">
                      {selectable && (
                        <input
                          type="checkbox"
                          aria-label={`${singer?.name} 참여작 선정`}
                          className="h-6 w-6 shrink-0 accent-[var(--c-yellow)]"
                          checked={picked.includes(c.id)}
                          onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))}
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{singer?.name}</span>
                        <span className="block text-[14px] text-muted-blue">
                          {PLATFORM_LABEL[c.platform]}, {formatDate(c.createdAt)}
                        </span>
                      </span>
                      {selected && <span className="badge-yellow text-[13px]">선정</span>}
                      <CoverVideoLink cover={c} singerName={singer?.name ?? "가창자"} />
                    </li>
                  );
                })}
              </ul>
            )}
            {entries.length > 0 && <p className="mt-2 text-[13px] text-muted-blue">{COVER_LINK_NOTE}</p>}
          </BluePanel>
        </div>

        <div>
          <Paper aria-labelledby="ch-reward">
            <PaperTitle id="ch-reward">창작자의 보상 제안</PaperTitle>
            <p className="text-[16px]">{ch.rewardOffer ?? "보상 제안 없이 진행해요."}</p>
            <p className="field-hint">{REWARD_DISCLAIMER}</p>
            {ch.status === "selected" && ch.rewardOffer && (
              <label className="mt-3 flex items-start gap-3 rounded-md border border-ink bg-paper p-3 text-[15px]">
                <input
                  type="checkbox"
                  className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--c-ink)]"
                  checked={ch.rewardConfirmedByParties}
                  disabled={!isOwner || busy}
                  onChange={async (e) => {
                    const value = e.target.checked;
                    setBusy(true);
                    try {
                      merge({ challenges: [await apiFetch<Challenge>(`/api/challenges/${ch.id}/reward-confirm`, { json: { value } })] });
                    } catch (err) {
                      setMsg({ kind: "err", text: msgOf(err) });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  data-testid="reward-confirm"
                />
                <span>
                  <b>당사자 확인: 보상을 주고받았어요</b>
                  <br />
                  <span className="text-muted-silver">창작자와 참여자가 스스로 표시해요. SINGIT이 지급을 확인한 것은 아니에요.</span>
                </span>
              </label>
            )}
          </Paper>

          {isOwner && (
            <Paper aria-labelledby="ch-manage" data-testid="owner-panel">
              <PaperTitle id="ch-manage">챌린지 관리</PaperTitle>
              <p className="mb-3 text-[14px] text-muted-silver">
                작성 중 → 참여 받는 중 → 마감 → 선정 완료 순서로 진행돼요. 종료 전에는 언제든 취소할 수 있어요.
              </p>
              {allowed.length === 0 ? (
                <p className="text-[15px] font-semibold">종료된 챌린지예요. 더 바꿀 수 없어요.</p>
              ) : (
                <div className="grid gap-2">
                  {allowed
                    .filter((s) => s !== "cancelled")
                    .map((to) => (
                      <button key={to} type="button" className="btn-cta" disabled={busy} onClick={() => go(to)} data-testid={`to-${to}`}>
                        {ACTION_LABEL[to]}
                        {to === "selected" && picked.length > 0 ? ` (${picked.length})` : ""}
                      </button>
                    ))}
                  {allowed.includes("cancelled") &&
                    (confirmCancel ? (
                      <div className="rounded-md border-[1.5px] border-danger-ink p-3">
                        <p className="mb-2 text-[15px] font-semibold text-danger-ink">취소하면 되돌릴 수 없어요. 참여자에게 취소 알림이 가요.</p>
                        <div className="flex gap-2">
                          <button type="button" className="btn-key flex-1 border-danger-ink text-danger-ink" disabled={busy} onClick={() => go("cancelled")} data-testid="to-cancelled">
                            취소 확정
                          </button>
                          <button type="button" className="btn-key flex-1" onClick={() => setConfirmCancel(false)}>
                            돌아가기
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" className="btn-key" onClick={() => setConfirmCancel(true)}>
                        챌린지 취소
                      </button>
                    ))}
                </div>
              )}
              {ch.status === "closed" && <p className="field-hint mt-2">참여작 목록에서 선정할 작품을 체크한 뒤 선정 확정을 누르세요.</p>}
            </Paper>
          )}

          {accepting && song && isPublic(song) && (
            <Link href={joinHref} className="btn-cta mb-4 w-full" data-testid="join-challenge">
              이 챌린지에 참여하기
            </Link>
          )}
          {ch.status === "open" && !accepting && (
            <p className="paper mb-4 p-4 text-[15px] font-semibold" data-testid="join-closed">
              마감 시각({formatKstDateTime(ch.deadline)})이 지나 새 참여를 받지 않아요.
            </p>
          )}
        </div>
      </div>
    </PageScreen>
  );
}

export function ChallengeNewView() {
  const songs = useStore((s) => s.songs);
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const merge = useStore((s) => s.merge);
  const router = useRouter();
  const uid = useId();
  const mine = songs.filter((s) => !!me && s.creatorId === me.id && isPublic(s) && s.coverPolicy === "open");
  const [f, setF] = useState({ songId: "", title: "", description: "", rewardOffer: "", deadline: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const songId = f.songId || mine[0]?.id || "";

  if (!hydrated) return <LoadingScreen />;
  if (!me) {
    return (
      <PageScreen title="챌린지 만들기" meta="곡 커버는 챌린지 없이도 받을 수 있어요. 기간을 정해 참여작을 모으고 선정하고 싶을 때 만드세요.">
        <LoginRequired next="/challenges/new">챌린지를 만들려면 로그인하세요. 내가 등록한 공개 곡으로 만들 수 있어요.</LoginRequired>
      </PageScreen>
    );
  }

  const save = async (status: "draft" | "open") => {
    if (busy) return;
    const er: Record<string, string> = {};
    if (!songId) er.songId = "챌린지를 열 곡을 고르세요.";
    if (!f.title.trim()) er.title = "챌린지 제목을 입력하세요.";
    const dl = kstDateToDeadline(f.deadline);
    if (!dl.ok) er.deadline = dl.error;
    else if (Date.parse(dl.iso) < Date.now()) er.deadline = "마감일은 오늘 이후여야 해요.";
    setErrors(er);
    const first = Object.keys(er)[0];
    if (first) return document.getElementById(`${uid}-${first}`)?.focus();
    setBusy(true);
    try {
      const ch = await apiFetch<Challenge>("/api/challenges", {
        json: { songId, title: f.title.trim(), description: f.description.trim(), rewardOffer: f.rewardOffer.trim(), deadlineDate: f.deadline, publish: status === "open" },
      });
      merge({ challenges: [ch] });
      router.push(`/challenges/${ch.id}`);
    } catch (e) {
      const fe = e instanceof ApiClientError ? e.fields : {};
      setErrors(Object.keys(fe).length ? fe : { title: msgOf(e) });
      const k = Object.keys(fe)[0] ?? "title";
      document.getElementById(`${uid}-${k}`)?.focus();
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k] && <p id={`${uid}-${k}-err`} className="field-error" role="alert">{errors[k]}</p>;
  const inv = (k: string) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${uid}-${k}-err` : undefined });

  return (
    <PageScreen title="챌린지 만들기" meta="곡 커버는 챌린지 없이도 받을 수 있어요. 기간을 정해 참여작을 모으고 선정하고 싶을 때 만드세요.">
      <Paper as="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); save("open"); }} noValidate>
        <label htmlFor={`${uid}-songId`} className="field-label">곡</label>
        <select id={`${uid}-songId`} className="input" value={songId} onChange={(e) => setF({ ...f, songId: e.target.value })} {...inv("songId")}>
          {mine.length === 0 && <option value="">공개된 내 곡이 없어요</option>}
          {mine.map((s) => (
            <option key={s.id} value={s.id}>
              {s.number} {s.title}
            </option>
          ))}
        </select>
        {err("songId")}
        <label htmlFor={`${uid}-title`} className="field-label mt-4">제목</label>
        <input id={`${uid}-title`} className="input" maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} {...inv("title")} data-testid="ch-title" />
        {err("title")}
        <label htmlFor={`${uid}-desc`} className="field-label mt-4">설명</label>
        <textarea id={`${uid}-desc`} className="input" maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <label htmlFor={`${uid}-reward`} className="field-label mt-4">보상 제안 (선택)</label>
        <input id={`${uid}-reward`} className="input" maxLength={200} placeholder="예: 선정작 크레딧 표기, 직접 보내는 감사 선물" value={f.rewardOffer} onChange={(e) => setF({ ...f, rewardOffer: e.target.value })} />
        <p className="field-hint">{REWARD_DISCLAIMER}</p>
        <label htmlFor={`${uid}-deadline`} className="field-label mt-4">마감일</label>
        <input id={`${uid}-deadline`} type="date" className="input" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} {...inv("deadline")} data-testid="ch-deadline" />
        <p className="field-hint">{DEADLINE_RULE}</p>
        {err("deadline")}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" className="btn-key" disabled={busy} onClick={() => save("draft")} data-testid="ch-save-draft">
            작성 중으로 저장
          </button>
          <button type="submit" className="btn-cta" disabled={busy} data-testid="ch-publish">
            공개하기
          </button>
        </div>
      </Paper>
    </PageScreen>
  );
}

function EditField({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      <p id={`${id}-err`} className="field-error" role="alert">
        {error}
      </p>
    </div>
  );
}
