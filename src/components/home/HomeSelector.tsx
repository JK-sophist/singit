"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import {
  coverState,
  coverStateLabel,
  filterHeading,
  filterSongs,
  voiceCount,
  type FilterKey,
} from "@/lib/domain";
import { GENRES, type Song } from "@/lib/types";
import { songById, useStore, useUser } from "@/lib/store";
import { EqIcon } from "../EqIcon";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "recruiting", label: "커버 모집 중" },
  { key: "waiting-first", label: "첫 커버 대기" },
  ...GENRES.map((g) => ({ key: `genre:${g}` as FilterKey, label: g })),
];

export function HomeSelector() {
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const selectedId = useStore((s) => s.selectedSongId);
  const filter = useStore((s) => s.filter);
  const hydrated = useStore((s) => s.hydrated);
  const loadError = useStore((s) => s.loadError);
  const selected = songById(songs, selectedId);

  return (
    <div className="home" data-testid="home" aria-busy={!hydrated}>
      <section className="machine-screen home-a" aria-label="선택한 곡">
        {selected ? <SelectedPanel song={selected} voices={voiceCount(selected.id, covers)} /> : <SelectedPanelEmpty loading={!hydrated} />}
      </section>
      <section className="machine-screen home-b" aria-label="선곡 목록">
        <div className="panel-blue flex min-h-0 flex-1 flex-col bg-blue">
          <FilterChips value={filter} />
          {hydrated ? (
            <SongList songs={filterSongs(songs, covers, filter)} heading={filterHeading(filter)} error={loadError} />
          ) : (
            <p className="px-3 py-10 text-center text-[16px] text-white" role="status">
              곡 목록을 불러오는 중…
            </p>
          )}
        </div>
      </section>
      <Controls song={selected} />
    </div>
  );
}

/** 곡을 불러오는 중이거나 공개된 곡이 없을 때 선택곡 자리 */
function SelectedPanelEmpty({ loading }: { loading: boolean }) {
  return (
    <div className="panel-brown relative bg-brown px-4 pb-3.5 pt-3 text-white lg:flex lg:flex-col lg:px-9 lg:pb-8 lg:pt-8" data-testid="selected-panel">
      <p className="font-retro text-[16px] leading-tight lg:text-[22px]">---번 곡</p>
      <p className="mt-0.5 text-[26px] font-extrabold leading-tight lg:mt-3 lg:text-[52px]" role="status">
        {loading ? "불러오는 중…" : "아직 공개된 곡이 없어요"}
      </p>
      <p className="mt-1 text-[16px] font-medium leading-snug lg:mt-3 lg:text-[21px]">{loading ? "\u00a0" : "첫 곡을 등록해 보세요."}</p>
    </div>
  );
}

function SelectedPanel({ song, voices }: { song: Song; voices: number }) {
  const creator = useUser(song.creatorId);
  const lyricLines = song.lyrics.split("\n");
  return (
    <div className="panel-brown relative bg-brown px-4 pb-3.5 pt-3 text-white lg:flex lg:flex-col lg:px-9 lg:pb-8 lg:pt-8" aria-live="polite" data-testid="selected-panel">
      <div className="flex items-center justify-between gap-2">
        <p className="font-retro text-[16px] leading-tight lg:text-[22px]">{song.number}번 곡</p>
        <Link href={`/songs/${song.id}`} className="-my-2 rounded px-1 py-2 text-[14px] font-semibold text-cream underline underline-offset-4 hover:text-white lg:text-[16px]">
          곡 정보
        </Link>
      </div>
      <h1 className="mt-0.5 text-balance text-[26px] font-extrabold leading-tight tracking-[-0.01em] lg:mt-3 lg:text-[52px]" data-testid="selected-title">
        {song.title}
      </h1>
      <div className="mt-1 flex items-end justify-between gap-3 lg:mt-3">
        <p className="text-[16px] font-medium leading-snug lg:text-[21px]">
          {creator?.name} 작곡, {song.genre}, {song.voice},<br className="lg:hidden" /> <span className="whitespace-nowrap">빠르기 {song.bpm}</span>
        </p>
        <span className="badge-yellow text-[16px] lg:text-[20px]" data-testid="selected-voices">목소리 {voices}</span>
      </div>
      <p className="mt-2 text-[18px] font-semibold leading-snug lg:hidden">{song.lyricLine}</p>
      {/* PC: 선곡기 가사 화면으로 확장 */}
      <div className="mt-auto hidden pt-8 lg:block" role="group" aria-label="가사 미리보기">
        <ol className="space-y-2 border-t border-brown-deep pt-6">
          {lyricLines.slice(0, 4).map((line, i) => (
            <li key={i} className={i === 0 ? "text-[28px] font-bold leading-snug text-yellow" : "text-[22px] font-medium leading-snug text-cream"}>
              {line}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function FilterChips({ value }: { value: FilterKey }) {
  const setFilter = useStore((s) => s.setFilter);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [value]);

  return (
    <div className="shrink-0 border-b border-blue-line/40 px-3 pb-2 pt-3 lg:px-5 lg:pt-5">
      <div className="hscroll-fade relative">
      <div ref={ref} role="group" aria-label="선곡 필터" className="hscroll flex gap-2 pb-2 pr-6">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className="chip" aria-pressed={value === f.key} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>
      </div>
    </div>
  );
}

function SongList({ songs, heading, error }: { songs: Song[]; heading: string; error: string | null }) {
  const covers = useStore((s) => s.covers);
  const selectedId = useStore((s) => s.selectedSongId);
  const selectSong = useStore((s) => s.selectSong);
  const setFilter = useStore((s) => s.setFilter);
  const player = useStore((s) => s.player);
  const sorted = useMemo(() => [...songs].sort((a, b) => a.number - b.number), [songs]);

  return (
    <div className="vscroll min-h-0 flex-1 px-3 pb-3 lg:px-5" data-testid="song-list">
      <h2 className="sticky top-0 z-10 flex items-baseline gap-2 bg-blue pb-1 pt-3 text-[16px] font-extrabold text-yellow lg:text-[18px]">
        {heading} <span className="text-[14px] font-semibold text-muted-blue">{sorted.length}곡</span>
      </h2>
      {error ? (
        <p className="py-10 text-center text-[16px] text-white" role="alert">
          {error}
        </p>
      ) : sorted.length === 0 ? (
        <div className="py-10 text-center text-white">
          <p className="text-[16px]">이 조건에 맞는 곡이 아직 없어요.</p>
          <button type="button" className="chip mt-3" onClick={() => setFilter("all")}>
            전체 곡 보기
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-blue-line">
          {sorted.map((s) => {
            const v = voiceCount(s.id, covers);
            const st = coverState(s, covers);
            const isSel = s.id === selectedId;
            const isPlaying = player.songId === s.id && (player.status === "playing" || player.status === "loading");
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => selectSong(s.id)}
                  className={`relative flex w-full items-center gap-3 py-3 pl-2 pr-2 text-left text-white transition-colors hover:bg-[#163c9e] lg:gap-5 lg:py-4 ${
                    isSel ? "bg-[#163c9e] shadow-[inset_4px_0_0_var(--c-yellow)]" : ""
                  }`}
                  data-testid={`song-row-${s.number}`}
                >
                  <span className="font-retro w-[60px] shrink-0 whitespace-nowrap text-[20px] lg:w-[72px] lg:text-[24px]">{s.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[18px] font-extrabold lg:text-[20px]">{s.title}</span>
                      {isPlaying && (
                        <span className="inline-flex shrink-0 items-center text-yellow">
                          <EqIcon />
                          <span className="sr-only">재생 중</span>
                        </span>
                      )}
                    </span>
                    <span className={`block truncate text-[14px] ${st === "waiting-first" ? "text-white" : "text-muted-blue"}`}>
                      {coverStateLabel(st, v)}
                    </span>
                  </span>
                  {isSel && <span className="shrink-0 rounded bg-yellow px-1.5 py-0.5 text-[12px] font-extrabold text-ink">선택</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Controls({ song }: { song: Song | undefined }) {
  const queueLen = useStore((s) => (s.hydrated ? s.queue.length : 0));
  const openNumberPad = useStore((s) => s.openNumberPad);
  const openQueue = useStore((s) => s.openQueue);
  return (
    <div className="home-c grid grid-cols-[1fr_1fr_1.35fr] gap-2 lg:gap-3" role="group" aria-label="선곡 조작">
      <button type="button" className="btn-key lg:min-h-[60px] lg:text-[18px]" onClick={() => openNumberPad(true)} data-testid="open-number-pad">
        번호 입력
      </button>
      <button type="button" className="btn-key lg:min-h-[60px] lg:text-[18px]" onClick={() => openQueue(true)} data-testid="open-queue">
        예약 {queueLen}곡
      </button>
      {song ? (
        <Link href={`/songs/${song.id}/sing`} className="btn-cta lg:min-h-[60px] lg:text-[20px]" data-testid="sing-cta">
          이 곡 부르기
        </Link>
      ) : (
        <button type="button" className="btn-cta lg:min-h-[60px] lg:text-[20px]" disabled data-testid="sing-cta">
          이 곡 부르기
        </button>
      )}
    </div>
  );
}
