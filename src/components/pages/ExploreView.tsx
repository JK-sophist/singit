"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { coverState, coverStateLabel, isPublic, voiceCount, type CoverState } from "@/lib/domain";
import { GENRES } from "@/lib/types";
import { apiFetch, errorText } from "@/lib/api";
import { useStore, userById, type Bundle } from "@/lib/store";
import { BluePanel, EmptyState, PageScreen, RowLink } from "../ui";

const STATUS: { key: "" | CoverState; label: string }[] = [
  { key: "", label: "모든 상태" },
  { key: "waiting-first", label: "첫 커버 대기" },
  { key: "recruiting", label: "커버 모집 중" },
  { key: "closed", label: "모집 마감" },
];

export function ExploreView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const hydrated = useStore((s) => s.hydrated);
  const merge = useStore((s) => s.merge);
  // 서버가 돌려준 검색 결과(곡 id 목록). 커버 상태 필터는 받은 커버로 화면에서 거른다
  const [found, setFound] = useState<{ key: string; ids: string[] } | null>(null);
  const [searchError, setSearchError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // 입력은 즉시 반영되도록 로컬 상태로 두고, URL은 공유·뒤로가기용으로만 동기화
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const genre = params.get("genre") ?? "";
  const status = (params.get("status") ?? "") as "" | CoverState;

  useEffect(() => {
    if (params.get("focus") === "search") inputRef.current?.focus();
  }, [params]);

  const update = (key: string, value: string) => {
    // 렌더 시점의 params가 아니라 현재 URL에서 출발해야 빠른 연속 입력 시 이전 값으로 덮어쓰지 않는다
    const next = new URLSearchParams(window.location.search);
    next.delete("focus");
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const term = q.trim().slice(0, 60);
  const key = `${term}\u0000${genre}`;
  useEffect(() => {
    if (!hydrated) return;
    const ctrl = new AbortController();
    const qs = new URLSearchParams({ limit: "200" });
    if (term) qs.set("q", term);
    if (genre) qs.set("genre", genre);
    // 입력 중에는 잠깐 기다렸다가 한 번만 요청한다
    const t = window.setTimeout(() => {
      apiFetch<Bundle>(`/api/songs?${qs.toString()}`, { signal: ctrl.signal })
        .then((b) => {
          merge(b);
          setFound({ key, ids: (b.songs ?? []).map((s) => s.id) });
          setSearchError("");
        })
        .catch((e) => {
          if (!ctrl.signal.aborted) setSearchError(errorText(e));
        });
    }, term ? 200 : 0);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
    };
  }, [hydrated, term, genre, key, merge]);

  const loading = !found || found.key !== key;
  const results = (found?.ids ?? [])
    .map((id) => songs.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => !!s && isPublic(s))
    .filter((s) => (status ? coverState(s, covers) === status : true))
    .sort((a, b) => a.number - b.number);

  return (
    <PageScreen title="곡 찾기" back={false} meta="곡명, 창작자, 가사, 곡 번호로 찾을 수 있어요." wide>
      <form
        role="search"
        className="paper mb-3 p-3 lg:mb-5 lg:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          inputRef.current?.blur();
        }}
      >
        <label htmlFor="q" className="field-label">
          검색어
        </label>
        <input
          ref={inputRef}
          id="q"
          type="search"
          className="input"
          placeholder="예: 라디오, 달무리, 1005"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            update("q", e.target.value);
          }}
          enterKeyHint="search"
        />
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-[1fr_1fr_auto]">
          <div>
            <label htmlFor="genre" className="field-label">
              장르
            </label>
            <select id="genre" className="input" value={genre} onChange={(e) => update("genre", e.target.value)}>
              <option value="">모든 장르</option>
              {GENRES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="status" className="field-label">
              커버 상태
            </label>
            <select id="status" className="input" value={status} onChange={(e) => update("status", e.target.value)}>
              {STATUS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>

      <BluePanel title="검색 결과" count={loading ? undefined : results.length} id="explore-results">
        <p className="sr-only" role="status" aria-live="polite">
          {loading ? "찾는 중" : `${results.length}곡 찾았어요`}
        </p>
        {searchError ? (
          <EmptyState>
            <span role="alert">{searchError}</span>
          </EmptyState>
        ) : loading && !found ? (
          <EmptyState>곡을 찾는 중…</EmptyState>
        ) : results.length === 0 ? (
          <EmptyState
            action={
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setQ("");
                  router.replace(pathname);
                }}
              >
                조건 지우기
              </button>
            }
          >
            조건에 맞는 곡이 없어요. 검색어나 필터를 바꿔 보세요.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-blue-line lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
            {results.map((s) => {
              const v = voiceCount(s.id, covers);
              const st = coverState(s, covers);
              return (
                <li key={s.id} className="lg:border-b lg:border-blue-line">
                  <RowLink href={`/songs/${s.id}`} testId={`explore-row-${s.number}`}>
                    <span className="font-retro w-[56px] shrink-0 self-start whitespace-nowrap pt-0.5 text-[20px]">{s.number}</span>
                    {/* 좁은 화면: 제목이 폭을 먼저 쓰고 상태는 둘째 줄. 넓은 화면: 상태를 오른쪽 열로 */}
                    <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                      <span className="block min-w-0 sm:flex-1">
                        <span className="line-clamp-2 break-keep text-[18px] font-extrabold leading-snug" data-testid="explore-title">
                          {s.title}
                        </span>
                        <span className="block truncate text-[14px] text-muted-blue">
                          {userById(s.creatorId)?.name}, {s.genre}
                        </span>
                      </span>
                      <span className={`mt-0.5 block text-[13px] font-bold sm:mt-0 sm:max-w-[45%] sm:shrink-0 sm:text-right ${st === "waiting-first" ? "text-yellow" : "text-muted-blue"}`}>
                        {coverStateLabel(st, v)}
                      </span>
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
