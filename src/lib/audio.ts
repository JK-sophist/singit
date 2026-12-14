"use client";

/**
 * 전역 오디오 컨트롤러. HTMLAudioElement 하나로 원곡 미리듣기와 MR을 모두 재생한다.
 * - 루트 레이아웃은 페이지 이동 시 다시 마운트되지 않으므로 재생이 유지된다.
 * - 이 요소는 React 트리 밖(document.body)에 붙는다. Next.js가 이전 페이지를 숨긴 채 보존해도
 *   페이지 안에 별도 <audio>가 남아 숨은 재생·동시 재생이 생기지 않는다.
 * - 자동재생 금지: play()는 사용자 조작 핸들러에서만 호출한다.
 */
import { isPublic } from "./domain";
import { songById, useStore, type TrackMode } from "./store";
import type { Song } from "./types";

let el: HTMLAudioElement | null = null;

const MSG = {
  load: { error: "음원을 불러오지 못했어요", errorDetail: "음원을 불러오지 못했어요. 네트워크 연결을 확인하고 '다시 시도'를 눌러 주세요." },
  blocked: { error: "브라우저가 재생을 막았어요", errorDetail: "브라우저가 재생을 막았어요. 재생 버튼을 한 번 더 눌러 주세요." },
  noOriginal: { error: "미리듣기 음원이 없어요", errorDetail: "이 곡은 미리듣기 음원이 아직 없어요. 곡 정보에서 가사를 보고 불러 볼 수 있어요." },
  noMr: { error: "MR이 없어요", errorDetail: "창작자가 이 곡의 MR을 올리지 않았어요." },
  hidden: { error: "지금은 들을 수 없는 곡이에요", errorDetail: "게시중단되었거나 권리 확인 전인 곡이라 재생을 멈췄어요." },
} as const;

function sourceOf(song: Song, mode: TrackMode) {
  return mode === "mr" ? song.mrUrl : song.audioUrl;
}

function audio(): HTMLAudioElement {
  if (el) return el;
  el = new Audio();
  el.preload = "none";
  el.dataset.singitPlayer = "global";
  document.body.appendChild(el); // 컨트롤 없는 audio는 화면에 보이지 않는다
  const set = useStore.getState().setPlayer;
  el.addEventListener("waiting", () => set({ status: "loading" }));
  el.addEventListener("playing", () => set({ status: "playing", error: null, errorDetail: null }));
  el.addEventListener("pause", () => {
    if (useStore.getState().player.status !== "error") set({ status: "paused" });
  });
  el.addEventListener("ended", () => set({ status: "paused", position: 0 }));
  el.addEventListener("timeupdate", () => set({ position: el!.currentTime }));
  el.addEventListener("loadedmetadata", () => set({ duration: el!.duration || 0 }));
  el.addEventListener("error", () => {
    if (!el?.getAttribute("src")) return;
    set({ status: "error", ...MSG.load });
    // 그 사이 게시중단·비공개로 바뀌어 음원을 줄 수 없게 된 경우에는 이유를 알린다
    const songId = useStore.getState().player.songId;
    void useStore
      .getState()
      .refreshCatalog()
      .then(() => {
        const s = useStore.getState();
        const song = songId ? songById(s.songs, songId) : undefined;
        if (song && !isPublic(song) && s.player.songId === songId) set({ status: "error", ...MSG.hidden });
      })
      .catch(() => undefined);
  });
  // 재생 중인 곡이 게시중단·비공개로 바뀌면 즉시 멈춘다
  useStore.subscribe((s, prev) => {
    if (s.songs === prev.songs || !s.player.songId) return;
    const song = songById(s.songs, s.player.songId);
    if (song && !isPublic(song) && s.player.status !== "error") {
      el?.pause();
      set({ status: "error", ...MSG.hidden });
    }
  });
  return el;
}

/** 사용자 조작으로만 호출: 곡과 모드(원곡/MR)를 재생한다. 다른 소스를 재생하면 이전 소스는 멈춘다. */
export async function playTrack(songId: string, mode: TrackMode = "original") {
  const { songs, player, setPlayer } = useStore.getState();
  const song = songById(songs, songId);
  if (!song) return;
  if (!isPublic(song)) {
    el?.pause();
    setPlayer({ songId, mode, status: "error", ...MSG.hidden, position: 0, duration: 0 });
    return;
  }
  const src = sourceOf(song, mode);
  if (!src) {
    el?.pause();
    setPlayer({ songId, mode, status: "error", ...(mode === "mr" ? MSG.noMr : MSG.noOriginal), position: 0, duration: 0 });
    return;
  }
  const a = audio();
  // 원곡과 MR 주소가 같아도(시연 fixture) 곡·모드가 같을 때만 이어서 재생한다
  const sameTrack = player.songId === songId && player.mode === mode && a.getAttribute("src") === src && player.status !== "error";
  if (!sameTrack) {
    a.pause();
    a.setAttribute("src", src);
    a.load();
    setPlayer({ songId, mode, status: "loading", error: null, errorDetail: null, position: 0, duration: 0 });
  } else {
    setPlayer({ status: "loading", error: null, errorDetail: null });
  }
  try {
    await a.play();
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "AbortError") return; // 다른 곡으로 바꾼 경우
    // 소스 로드 실패는 play()가 NotSupportedError로 먼저 거부된다 → 불러오기 실패로 안내
    setPlayer({ status: "error", ...(name === "NotAllowedError" ? MSG.blocked : MSG.load) });
  }
}

export function pause() {
  el?.pause();
}

/** 해당 곡·모드가 재생(또는 로딩) 중이면 멈추고, 아니면 재생한다 */
export function togglePlay(songId: string, mode: TrackMode = "original") {
  const { player } = useStore.getState();
  if (player.songId === songId && player.mode === mode && (player.status === "playing" || player.status === "loading")) {
    pause();
  } else {
    void playTrack(songId, mode);
  }
}

export function seek(seconds: number) {
  if (el && Number.isFinite(seconds)) el.currentTime = seconds;
}
