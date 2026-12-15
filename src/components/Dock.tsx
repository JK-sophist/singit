"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { togglePlay } from "@/lib/audio";
import { voiceCount } from "@/lib/domain";
import { songById, useStore, type TrackMode } from "@/lib/store";
import { QueueSyncNotice } from "./QueueSyncNotice";

const NAV = [
  { href: "/", label: "홈" },
  { href: "/explore", label: "탐색" },
  { href: "/upload", label: "등록", accent: true },
  { href: "/challenges", label: "챌린지" },
  { href: "/my", label: "MY" },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`) || (href === "/explore" && pathname.startsWith("/songs"));
}

export function MiniPlayer() {
  const player = useStore((s) => s.player);
  const selectedSongId = useStore((s) => s.selectedSongId);
  const songs = useStore((s) => s.songs);
  const covers = useStore((s) => s.covers);
  const queue = useStore((s) => s.queue);
  const toggleQueue = useStore((s) => s.toggleQueue);
  const hydrated = useStore((s) => s.hydrated);

  // 한 번이라도 재생을 시작한 트랙은 일시정지·오류 상태에서도 유지한다(이어듣기 대상이 바뀌지 않게).
  // 선택곡을 새로 재생하는 것은 '선택곡 듣기'라는 별도 조작이다.
  const trackSong = player.songId && player.status !== "idle" ? songById(songs, player.songId) : undefined;
  const selected = songById(songs, selectedSongId);
  const song = trackSong ?? selected;
  if (!song) return null;

  const mode: TrackMode = trackSong ? player.mode : "original";
  const status = trackSong ? player.status : "idle";
  const isPlaying = status === "playing";
  const isLoading = status === "loading";
  const isError = status === "error";
  const reserved = hydrated && queue.includes(song.id);
  const differsFromSelected = !!trackSong && !!selected && trackSong.id !== selected.id;
  const progress = trackSong && player.duration > 0 ? Math.min(100, (player.position / player.duration) * 100) : 0;

  const playLabel = isPlaying ? "일시정지" : isLoading ? "불러오는 중…" : isError ? "다시 시도" : status === "paused" ? "이어듣기" : "미리듣기";
  const trackName = `${song.title}${mode === "mr" ? " MR" : ""}`;

  return (
    <div className="relative flex h-[var(--player-h)] items-center gap-2 px-3 lg:h-full lg:flex-1 lg:px-6" aria-label="미니 플레이어" role="region">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-ink-2 lg:hidden" aria-hidden>
        <div className="h-full bg-yellow transition-[width] duration-200" style={{ width: `${progress}%` }} />
      </div>
      <button
        type="button"
        className="btn-pill-dark min-w-[84px]"
        aria-pressed={isPlaying}
        aria-label={`${trackName} ${playLabel}`}
        onClick={() => togglePlay(song.id, mode)}
        data-testid="mini-play"
      >
        {isLoading && <Loader2 aria-hidden size={16} className="spin" />}
        {playLabel}
      </button>
      <div className="min-w-0 flex-1">
        <Link href={`/songs/${song.id}`} className="block truncate text-[15px] font-bold leading-tight text-white hover:underline" data-testid="mini-track">
          {differsFromSelected && (
            <span className="mr-1.5 text-[13px] font-bold text-yellow">{isPlaying || isLoading ? "재생 중" : "멈춤"}</span>
          )}
          {mode === "mr" && (
            <span className="mr-1.5 rounded bg-yellow px-1 text-[12px] font-extrabold text-ink" data-testid="mini-mode">
              MR
            </span>
          )}
          {song.title} 목소리 {voiceCount(song.id, covers)}
        </Link>
        {isError ? (
          <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-yellow" data-testid="player-status" aria-hidden>
            {player.error}
          </p>
        ) : differsFromSelected && selected ? (
          <button
            type="button"
            className="block min-h-[24px] max-w-full truncate text-left text-[13px] font-semibold text-yellow underline underline-offset-2"
            onClick={() => togglePlay(selected.id, "original")}
            data-testid="play-selected"
          >
            선택곡 듣기: {selected.title}
          </button>
        ) : (
          isPlaying && trackSong?.integrity.clock === "demo-fixture" && <p className="truncate text-[12px] leading-tight text-muted-ink">시연용 테스트 톤이 재생돼요</p>
        )}
        <p className="sr-only" role="status" aria-live="polite" data-testid="player-live">
          {isError ? player.errorDetail : ""}
        </p>
      </div>
      <button
        type="button"
        className="btn-pill-dark"
        aria-pressed={reserved}
        onClick={() => toggleQueue(song.id)}
        aria-label={reserved ? `${song.title} 예약 취소` : `${song.title} 예약`}
      >
        {reserved ? "예약됨" : "예약"}
      </button>
    </div>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="주 메뉴" className="h-[var(--nav-h)] border-t border-[#2e3036] lg:h-full lg:border-l lg:border-t-0 lg:pl-2">
      <ul className="grid h-full grid-cols-5 items-center lg:flex lg:gap-1">
        {NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href} className="flex justify-center">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={
                  "accent" in item
                    ? "inline-flex min-h-[40px] min-w-[60px] items-center justify-center rounded-lg bg-red px-3 text-[15px] font-bold text-white hover:bg-[#c4161f]"
                    : `relative inline-flex min-h-[44px] min-w-[56px] items-center justify-center px-2 text-[15px] font-bold ${active ? "text-white" : "text-muted-ink hover:text-white"}`
                }
              >
                {item.label}
                {active && !("accent" in item) && (
                  <span aria-hidden className="absolute bottom-1.5 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-white" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Dock() {
  return (
    <div className="dock fixed inset-x-0 bottom-0 z-40 bg-ink">
      <QueueSyncNotice variant="dock" />
      <div className="mx-auto max-w-[1280px] lg:flex lg:h-[var(--dock-h)] lg:items-center">
        <MiniPlayer />
        <BottomNav />
      </div>
    </div>
  );
}
