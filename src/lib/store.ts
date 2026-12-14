"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import * as demo from "./demo/fixtures";
import type { Challenge, Cover, Report, RightsStatus, Song } from "./types";
import { isPublic, type FilterKey } from "./domain";

export type PlayerStatus = "idle" | "loading" | "playing" | "paused" | "error";
/** 원곡 미리듣기 | MR. 둘 다 같은 전역 오디오 하나로 재생한다. */
export type TrackMode = "original" | "mr";

export interface PlayerState {
  songId: string | null;
  mode: TrackMode;
  status: PlayerStatus;
  /** 짧은 원인(미니 플레이어 한 줄에 들어가는 길이) */
  error: string | null;
  /** 원인과 해결 방법 전체(스크린리더·상세 화면) */
  errorDetail: string | null;
  position: number;
  duration: number;
}

interface DemoData {
  songs: Song[];
  covers: Cover[];
  challenges: Challenge[];
  reports: Report[];
  readNoticeIds: string[];
}

interface State extends DemoData {
  selectedSongId: string;
  filter: FilterKey;
  queue: string[];
  loggedIn: boolean;
  player: PlayerState;
  numberPadOpen: boolean;
  queueOpen: boolean;
  hydrated: boolean;

  selectSong: (id: string) => void;
  setFilter: (f: FilterKey) => void;
  toggleQueue: (id: string) => void;
  removeFromQueue: (id: string) => void;
  setLoggedIn: (v: boolean) => void;
  setPlayer: (p: Partial<PlayerState>) => void;
  openNumberPad: (v: boolean) => void;
  openQueue: (v: boolean) => void;
  addCover: (c: Cover) => void;
  addSong: (s: Song) => void;
  upsertChallenge: (c: Challenge) => void;
  addReport: (r: Report) => void;
  updateReport: (r: Report) => void;
  updateSong: (id: string, patch: Partial<Song>) => void;
  updateCover: (id: string, patch: Partial<Cover>) => void;
  /** 운영자 권리 처리: 상태 변경과 이력 기록을 함께 한다 */
  reviewRights: (songId: string, to: RightsStatus, reason: string, actor: string) => void;
  /** 소유자 권리 정보 보완 제출 → 다시 확인 대기 */
  resubmitRights: (songId: string, rights: Song["rights"], reason: string, actor: string) => void;
  markNoticesRead: (ids: string[]) => void;
  resetDemo: () => void;
}

const initialData = (): DemoData => ({
  songs: demo.songs,
  covers: demo.covers,
  challenges: demo.challenges,
  reports: demo.reports,
  readNoticeIds: demo.notices.filter((n) => n.read).map((n) => n.id),
});

/** 선택곡이 비공개(게시중단·권리 미확인)가 되면 공개 곡으로 바꾼다 */
function safeSelected(songs: Song[], selectedId: string): string {
  const cur = songs.find((s) => s.id === selectedId);
  if (cur && isPublic(cur)) return selectedId;
  const def = songs.find((s) => s.id === demo.DEFAULT_SELECTED_SONG_ID);
  if (def && isPublic(def)) return def.id;
  return songs.find(isPublic)?.id ?? selectedId;
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      ...initialData(),
      selectedSongId: demo.DEFAULT_SELECTED_SONG_ID,
      filter: "waiting-first",
      queue: [],
      loggedIn: false,
      player: { songId: null, mode: "original", status: "idle", error: null, errorDetail: null, position: 0, duration: 0 },
      numberPadOpen: false,
      queueOpen: false,
      hydrated: false,

      selectSong: (id) => set({ selectedSongId: id }),
      setFilter: (filter) => set({ filter }),
      toggleQueue: (id) =>
        set((s) => ({ queue: s.queue.includes(id) ? s.queue.filter((q) => q !== id) : [...s.queue, id] })),
      removeFromQueue: (id) => set((s) => ({ queue: s.queue.filter((q) => q !== id) })),
      setLoggedIn: (loggedIn) => set({ loggedIn }),
      setPlayer: (p) => set((s) => ({ player: { ...s.player, ...p } })),
      openNumberPad: (numberPadOpen) => set({ numberPadOpen }),
      openQueue: (queueOpen) => set({ queueOpen }),
      addCover: (c) => set((s) => ({ covers: [...s.covers, c] })),
      addSong: (song) => set((s) => ({ songs: [...s.songs, song] })),
      upsertChallenge: (c) =>
        set((s) => ({
          challenges: s.challenges.some((x) => x.id === c.id)
            ? s.challenges.map((x) => (x.id === c.id ? c : x))
            : [...s.challenges, c],
        })),
      addReport: (r) => set((s) => ({ reports: [...s.reports, r] })),
      updateReport: (r) => set((s) => ({ reports: s.reports.map((x) => (x.id === r.id ? r : x)) })),
      updateSong: (id, patch) =>
        set((s) => {
          const songs = s.songs.map((x) => (x.id === id ? { ...x, ...patch } : x));
          return { songs, selectedSongId: safeSelected(songs, s.selectedSongId) };
        }),
      reviewRights: (songId, to, reason, actor) =>
        set((s) => {
          const at = new Date().toISOString();
          const songs = s.songs.map((x) =>
            x.id === songId ? { ...x, rightsStatus: to, rightsLog: [...x.rightsLog, { at, actor, from: x.rightsStatus, to, reason }] } : x,
          );
          return { songs, selectedSongId: safeSelected(songs, s.selectedSongId) };
        }),
      resubmitRights: (songId, rights, reason, actor) =>
        set((s) => {
          const at = new Date().toISOString();
          const songs = s.songs.map((x) =>
            x.id === songId
              ? { ...x, rights, rightsStatus: "pending" as const, rightsLog: [...x.rightsLog, { at, actor, from: x.rightsStatus, to: "pending" as const, reason }] }
              : x,
          );
          return { songs, selectedSongId: safeSelected(songs, s.selectedSongId) };
        }),
      updateCover: (id, patch) => set((s) => ({ covers: s.covers.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      markNoticesRead: (ids) => set((s) => ({ readNoticeIds: Array.from(new Set([...s.readNoticeIds, ...ids])) })),
      resetDemo: () =>
        set({ ...initialData(), queue: [], selectedSongId: demo.DEFAULT_SELECTED_SONG_ID, filter: "waiting-first", loggedIn: false }),
    }),
    {
      name: "singit-demo-v3",
      storage: createJSONStorage(() => (typeof window === "undefined" ? undefined : window.localStorage) as Storage),
      // SSR과 첫 클라이언트 렌더를 일치시키기 위해 마운트 후 수동 복원
      skipHydration: true,
      partialize: (s) => ({
        queue: s.queue,
        loggedIn: s.loggedIn,
        selectedSongId: s.selectedSongId,
        filter: s.filter,
        // 시연 중 변경(등록·신고·운영자 처리)을 새로고침 후에도 유지. fixture가 바뀌면 name 버전을 올린다.
        songs: s.songs,
        covers: s.covers,
        challenges: s.challenges,
        reports: s.reports,
        readNoticeIds: s.readNoticeIds,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        const songs = p.songs ?? current.songs;
        return {
          ...current,
          queue: p.queue ?? current.queue,
          loggedIn: p.loggedIn ?? current.loggedIn,
          selectedSongId: safeSelected(songs, p.selectedSongId ?? current.selectedSongId),
          filter: p.filter ?? current.filter,
          songs,
          covers: p.covers ?? current.covers,
          challenges: p.challenges ?? current.challenges,
          reports: p.reports ?? current.reports,
          readNoticeIds: p.readNoticeIds ?? current.readNoticeIds,
        };
      },
      onRehydrateStorage: () => () => {
        useStore.setState({ hydrated: true });
      },
    },
  ),
);

export const songById = (songs: Song[], id: string | null | undefined) => songs.find((s) => s.id === id);
export const userById = (id: string) => demo.users.find((u) => u.id === id);
