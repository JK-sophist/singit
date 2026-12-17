"use client";

/**
 * 클라이언트 상태. 서버(API)가 원본이고, 여기 있는 곡·커버·챌린지·사용자는 화면용 캐시다.
 * - 처음 화면이 열리면 boot()가 로그인 정보와 카탈로그(/api/catalog)를 불러온다.
 * - 변경(등록·신고·챌린지 처리 등)은 API를 부르고, 서버가 돌려준 결과로 캐시를 갱신한다.
 * - 브라우저에 저장하는 것은 화면 선호(선택곡·필터)와 로그인 전 예약 목록뿐이다. 운영 데이터는 저장하지 않는다.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { ApiClientError, apiFetch } from "./api";
import { isAcceptingEntries, isPublic, type FilterKey } from "./domain";
import type { Challenge, Cover, Me, Notice, Song, User } from "./types";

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

export interface Bundle {
  songs?: Song[];
  covers?: Cover[];
  challenges?: Challenge[];
  users?: User[];
}

interface State {
  songs: Song[];
  covers: Cover[];
  challenges: Challenge[];
  users: Record<string, User>;
  me: Me | null;
  /** 서버가 시연 모드(SINGIT_DEMO_MODE=true)로 실행 중인지. 헤더 DEMO 표시에 쓴다 */
  demoMode: boolean;
  /** 메일 발송 등록 여부. 확인 전·확인 실패 때는 true로 두고 서버 응답에 맡긴다 */
  mailReady: boolean;
  notices: Notice[];
  /** 로그인 확인과 카탈로그 첫 로딩이 끝났는지 */
  hydrated: boolean;
  /** 카탈로그를 불러오지 못한 경우 안내 문구 */
  loadError: string | null;
  selectedSongId: string;
  filter: FilterKey;
  queue: string[];
  /** 로그인 사용자의 예약 목록 서버 저장 상태. 실패를 숨기지 않는다(검수 P2-03) */
  queueSync: QueueSync;
  player: PlayerState;
  numberPadOpen: boolean;
  queueOpen: boolean;

  boot: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  /** 서버 응답으로 캐시 갱신(같은 id는 교체) */
  merge: (b: Bundle) => void;
  setMe: (me: Me | null) => Promise<void>;
  selectSong: (id: string) => void;
  setFilter: (f: FilterKey) => void;
  toggleQueue: (id: string) => void;
  removeFromQueue: (id: string) => void;
  /** 저장에 실패한 예약 목록을 다시 저장한다 */
  retryQueueSave: () => void;
  /** 저장하지 못한 변경을 버리고 서버에 저장된 목록으로 되돌린다 */
  revertQueue: () => void;
  /** 예약 목록을 서버에서 다시 불러온다(처음 불러오기 실패 시) */
  reloadQueue: () => Promise<void>;
  setPlayer: (p: Partial<PlayerState>) => void;
  openNumberPad: (v: boolean) => void;
  openQueue: (v: boolean) => void;
  setNotices: (n: Notice[]) => void;
  markNoticesRead: (ids: string[]) => Promise<void>;
}

export interface QueueSync {
  /**
   * loading: 로그인 직후 서버 목록을 불러오는 중(이때 누른 예약은 불러온 목록 위에 다시 적용) · idle: 서버와 같음 · saving: 저장 중
   * · error: 저장 실패(화면 목록은 아직 저장되지 않음) · load-error: 서버 목록을 불러오지 못함
   */
  status: "loading" | "idle" | "saving" | "error" | "load-error";
  message: string | null;
  /** 서버가 마지막으로 확정한 목록. 모르면 null */
  saved: string[] | null;
}

const QUEUE_IDLE: QueueSync = { status: "idle", message: null, saved: null };
const QUEUE_LOADING: QueueSync = { status: "loading", message: null, saved: null };

function queueErrorText(e: unknown): string {
  const status = e instanceof ApiClientError ? e.status : 0;
  if (status === 0) return "예약을 저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.";
  if (status === 401) return "로그인이 끝나 예약을 저장하지 못했어요. 다시 로그인한 뒤 시도해 주세요.";
  if (status === 429) return "요청이 많아 예약을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
  return "서버 문제로 예약을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

const upsert = <T extends { id: string }>(list: T[], items: T[] | undefined): T[] => {
  if (!items?.length) return list;
  const byId = new Map(list.map((x) => [x.id, x]));
  for (const it of items) byId.set(it.id, it);
  return Array.from(byId.values());
};

/** 기본 선택곡: 참여를 받는 챌린지가 있는 공개 곡 중 마감이 가장 가까운 곡, 없으면 번호가 가장 작은 공개 곡 */
function defaultSongId(songs: Song[], challenges: Challenge[]): string {
  const now = Date.now();
  const pub = new Set(songs.filter(isPublic).map((s) => s.id));
  const featured = challenges
    .filter((c) => pub.has(c.songId) && isAcceptingEntries(c, now))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))[0];
  if (featured) return featured.songId;
  return [...songs].filter(isPublic).sort((a, b) => a.number - b.number)[0]?.id ?? "";
}

/** 선택곡이 비공개(게시중단·권리 미확인)거나 없으면 기본 선택곡으로 바꾼다 */
function safeSelected(songs: Song[], challenges: Challenge[], selectedId: string): string {
  const cur = songs.find((s) => s.id === selectedId);
  if (cur && isPublic(cur)) return selectedId;
  return defaultSongId(songs, challenges);
}

const QUEUE_LIMIT = 100;

/** merge 순번과 항목별 마지막 merge 순번. 늦게 도착한 목록 응답이 더 새 값을 덮어쓰지 않게 한다 */
let mergeSeq = 0;
const touched = new Map<string, number>();

/*
 * 예약 목록 저장: 로그인 세션(세대)마다 한 번에 PUT 하나만 보낸다. 저장 중에 또 바뀌면 끝난 뒤 최신 목록을 다시 보낸다.
 * 그래서 늦게 도착한 응답이 더 새 의도를 덮지 않는다.
 * 로그아웃·계정 전환(setMe·boot)은 세대를 바꾼다(resetQueueSync). 이전 세대의 요청은
 *  - 현재 세대의 저장을 막지 않고(Codex 검증 V-01: 막으면 새 계정의 변경이 저장되지 않은 채 '정상'으로 보였다),
 *  - 응답이 와도 현재 화면·상태를 바꾸지 않는다.
 * 화면에서 응답을 무시해도 서버 쓰기는 취소되지 않는다. 그래서 서버 쓰기 순서는 따로 지킨다(재검수 RV-01):
 *  - 끝나지 않은 저장을 '전부' 기억하고, 같은 계정의 것이 모두 끝난 뒤에만 새 저장을 보낸다(A→B→A처럼 다른 계정을 거쳐도).
 *  - 이전 세대의 저장이 끝났는데 지금 같은 계정이고 새로 바꾼 것이 없으면, 서버 목록을 다시 읽어 화면과 맞춘다.
 * 범위: 이 문서(탭) 안의 순서만 보장한다. 새로고침·다른 탭·다른 기기와는 서버가 마지막에 처리한 저장이 남는다.
 */
let queueTimer: ReturnType<typeof setTimeout> | null = null;
let queueDirty = false;
let queueGen = 0;
/** 끝나지 않은 저장 요청 전부(계정·세대 무관). gen이 현재 세대와 다르면 이전 세션의 요청 */
const queueInflight = new Set<{ gen: number; owner: string; done: Promise<void> }>();
/** 계정별로 '이전 세션의 저장이 끝난' 횟수. 목록을 읽는 사이 값이 바뀌면 읽은 목록이 옛것일 수 있다 */
const staleSettled = new Map<string, number>();
/** queueSync.saved를 확정한 뒤 이전 세션의 저장이 끝나, 서버 목록이 saved와 다를 수 있다 */
let savedUncertain = false;
/** 서버 목록을 불러오기 전에 누른 예약·삭제(불러온 뒤 순서대로 다시 적용한다) */
let pendingOps: { id: string; add: boolean }[] = [];

function resetQueueSync() {
  if (queueTimer) clearTimeout(queueTimer);
  queueTimer = null;
  queueDirty = false;
  pendingOps = [];
  queueGen += 1;
}

const savingNow = () => [...queueInflight].some((r) => r.gen === queueGen);

function applyOps(base: string[], ops: { id: string; add: boolean }[]) {
  let q = base;
  for (const op of ops) {
    q = q.filter((x) => x !== op.id);
    if (op.add) q = [...q, op.id];
  }
  return q.slice(-QUEUE_LIMIT);
}

function scheduleQueueSave() {
  queueDirty = true;
  // 보내기 전이라도 저장된 것이 아니므로 바로 '저장 중'으로 표시한다
  useStore.setState((s) => ({ queueSync: { ...s.queueSync, status: "saving", message: null } }));
  if (queueTimer) clearTimeout(queueTimer);
  queueTimer = setTimeout(() => {
    queueTimer = null;
    void flushQueue();
  }, 250);
}

/** 응답 없는 저장을 기다리는 한도. 넘으면 실패로 알리고 뒤에서 기다리던 저장을 보낸다(끊긴 회선에서 '저장 중'에 갇히지 않게) */
const QUEUE_TIMEOUT_MS = 30_000;

async function flushQueue(): Promise<void> {
  const gen = queueGen;
  if (!queueDirty || savingNow()) return; // 같은 세대 요청이 끝나면 다시 부른다
  const owner = useStore.getState().me?.id;
  if (!owner) return;
  const prev = [...queueInflight].filter((r) => r.owner === owner);
  if (prev.length > 0) {
    // 같은 계정의 이전 세션 요청이 아직 끝나지 않음: 모두 끝난 뒤 보낸다(서버 쓰기 순서 보장)
    useStore.setState((s) => ({ queueSync: { ...s.queueSync, status: "saving", message: null } }));
    await Promise.all(prev.map((r) => r.done));
    if (gen !== queueGen) return;
    return flushQueue();
  }
  queueDirty = false;
  let finish!: () => void;
  const mine = { gen, owner, done: new Promise<void>((r) => (finish = r)) };
  queueInflight.add(mine);
  useStore.setState((s) => ({ queueSync: { ...s.queueSync, status: "saving", message: null } }));
  let saved: string[] | null = null;
  let error: unknown = null;
  try {
    saved = (await apiFetch<{ songIds: string[] }>("/api/me/queue", { method: "PUT", json: { songIds: useStore.getState().queue, ownerId: owner }, signal: AbortSignal.timeout(QUEUE_TIMEOUT_MS) })).songIds;
  } catch (e) {
    error = e;
  } finally {
    queueInflight.delete(mine);
    finish();
  }
  // 이전 세션의 응답: 내용은 현재 화면·상태에 쓰지 않는다(현재 세대의 저장은 따로 진행된다)
  if (gen !== queueGen || useStore.getState().me?.id !== owner) {
    onStaleSettled(owner);
    return;
  }
  if (saved === null) {
    // 화면 목록은 그대로 두되 저장되지 않았다고 알린다. 다시 시도하거나 되돌릴 수 있다
    queueDirty = true;
    // 응답을 못 받았으면(끊김·시간 초과) 서버가 저장했는지 알 수 없다: 되돌릴 때 서버 목록을 다시 읽는다
    if (error instanceof ApiClientError && error.status === 0) savedUncertain = true;
    useStore.setState((s) => ({ queueSync: { ...s.queueSync, status: "error", message: queueErrorText(error) } }));
    return;
  }
  savedUncertain = false;
  if (queueDirty) {
    // 저장하는 동안 또 바뀌었다: 화면 목록(더 새 의도)을 유지하고 바로 이어서 저장
    useStore.setState((s) => ({ queueSync: { ...s.queueSync, saved } }));
    if (!queueTimer) void flushQueue();
    return;
  }
  useStore.setState({ queue: saved, queueSync: { status: "idle", message: null, saved } });
}

/** 이전 세션의 저장이 (성공이든 실패든) 끝났다. 서버 목록이 바뀌었을 수 있으니 지금 같은 계정이면 화면과 맞춘다 */
function onStaleSettled(owner: string) {
  staleSettled.set(owner, (staleSettled.get(owner) ?? 0) + 1);
  const s = useStore.getState();
  if (s.me?.id !== owner) return;
  savedUncertain = true;
  // 새 변경이 있으면 이어서 저장되는 최신 목록이 서버를 덮는다. 불러오는 중이면 loadPrivate가 다시 읽는다
  if (s.queueSync.status === "idle" && !queueDirty) void s.reloadQueue();
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      songs: [],
      covers: [],
      challenges: [],
      users: {},
      me: null,
      demoMode: false,
      mailReady: true,
      notices: [],
      hydrated: false,
      loadError: null,
      selectedSongId: "",
      filter: "waiting-first",
      queue: [],
      queueSync: QUEUE_IDLE,
      player: { songId: null, mode: "original", status: "idle", error: null, errorDetail: null, position: 0, duration: 0 },
      numberPadOpen: false,
      queueOpen: false,

      boot: async () => {
        try {
          const { user, demoMode, mailReady } = await apiFetch<{ user: Me | null; csrfToken: string; demoMode: boolean; mailReady: boolean }>("/api/auth/me");
          // 로그인 상태면 서버 예약 목록을 받기 전까지 'loading': 그 사이 누른 예약을 빈 목록 기준으로 저장해 덮어쓰지 않는다
          resetQueueSync();
          const gen = queueGen;
          set({ me: user, demoMode, mailReady, queueSync: user ? QUEUE_LOADING : QUEUE_IDLE });
          await get().refreshCatalog();
          if (user && gen === queueGen) await loadPrivate(user);
          set({ hydrated: true, loadError: null });
        } catch {
          // 예약 목록도 받지 못했으면 '불러오지 못함'으로 둔다(빈 목록으로 저장하지 않음)
          if (get().queueSync.status === "loading") set({ queueSync: { status: "load-error", message: "예약 목록을 불러오지 못했어요. 연결을 확인하고 다시 불러와 주세요.", saved: null } });
          set({ hydrated: true, loadError: "곡 목록을 불러오지 못했어요. 네트워크 연결을 확인하고 새로고침해 주세요." });
        }
      },

      refreshCatalog: async () => {
        const started = mergeSeq;
        const b = await apiFetch<Required<Bundle>>("/api/catalog");
        set((s) => {
          // 요청을 보낸 뒤 다른 응답(상태 변경 등)으로 갱신된 항목은 더 새 값이므로 이 목록으로 덮어쓰지 않는다
          const newer = (id: string) => (touched.get(id) ?? -1) > started;
          const keep = <T extends { id: string }>(cur: T[], incoming: T[]) => {
            const ids = new Set(incoming.map((x) => x.id));
            return [...incoming.map((x) => (newer(x.id) ? (cur.find((c) => c.id === x.id) ?? x) : x)), ...cur.filter((x) => !ids.has(x.id) && newer(x.id))];
          };
          // 전에 보이던 곡이 목록에서 빠졌으면(게시중단·비공개 전환) '들을 수 없음'으로 남겨
          // 재생 중이면 멈추고 예약 목록에서 이유를 안내한다. 공개 화면에는 나오지 않는다.
          const listed = keep(s.songs, b.songs);
          const ids = new Set(listed.map((x) => x.id));
          const songs = [...listed, ...s.songs.filter((x) => !ids.has(x.id)).map((x) => ({ ...x, unavailable: true }))];
          const challenges = keep(s.challenges, b.challenges);
          return {
            songs,
            covers: keep(s.covers, b.covers),
            challenges,
            users: { ...s.users, ...Object.fromEntries(b.users.map((u) => [u.id, u])) },
            selectedSongId: safeSelected(songs, challenges, s.selectedSongId),
            queue: s.queue.filter((id) => songs.some((x) => x.id === id)),
          };
        });
      },

      merge: (b) =>
        set((s) => {
          mergeSeq += 1;
          for (const x of [...(b.songs ?? []), ...(b.covers ?? []), ...(b.challenges ?? [])]) touched.set(x.id, mergeSeq);
          const songs = upsert(s.songs, b.songs);
          const challenges = upsert(s.challenges, b.challenges);
          return {
            songs,
            covers: upsert(s.covers, b.covers),
            challenges,
            users: b.users?.length ? { ...s.users, ...Object.fromEntries(b.users.map((u) => [u.id, u])) } : s.users,
            selectedSongId: safeSelected(songs, challenges, s.selectedSongId),
          };
        }),

      setMe: async (me) => {
        const guestQueue = get().queue;
        resetQueueSync();
        const gen = queueGen;
        set({ me, notices: [], queueSync: me ? QUEUE_LOADING : QUEUE_IDLE, ...(me ? {} : { queue: [] }) });
        await get().refreshCatalog().catch(() => undefined);
        if (me && gen === queueGen) await loadPrivate(me, guestQueue);
      },

      selectSong: (id) => set({ selectedSongId: id }),
      setFilter: (filter) => set({ filter }),
      toggleQueue: (id) => {
        if (get().me && get().queueSync.status === "load-error") {
          // 서버 목록을 모르는 채로 저장하면 기존 예약을 덮어쓴다
          set((s) => ({ queueSync: { ...s.queueSync, message: "예약 목록을 아직 불러오지 못했어요. 다시 불러온 뒤 예약해 주세요." }}));
          return;
        }
        const cur = get().queue;
        const add = !cur.includes(id);
        const next = add ? [...cur, id].slice(-QUEUE_LIMIT) : cur.filter((q) => q !== id);
        set({ queue: next });
        if (!get().me) return;
        if (get().queueSync.status === "loading") pendingOps.push({ id, add });
        else scheduleQueueSave();
      },
      removeFromQueue: (id) => {
        if (get().me && get().queueSync.status === "load-error") return;
        set({ queue: get().queue.filter((q) => q !== id) });
        if (!get().me) return;
        if (get().queueSync.status === "loading") pendingOps.push({ id, add: false });
        else scheduleQueueSave();
      },
      retryQueueSave: () => {
        if (!get().me) return;
        queueDirty = true;
        void flushQueue();
      },
      revertQueue: () => {
        const saved = get().queueSync.saved;
        if (saved === null || savingNow()) return;
        resetQueueSync();
        if (savedUncertain) {
          // 마지막으로 확인한 목록이 옛것일 수 있으면 서버의 실제 목록으로 되돌린다
          void get().reloadQueue();
          return;
        }
        set({ queue: saved, queueSync: { status: "idle", message: null, saved } });
      },
      reloadQueue: async () => {
        const me = get().me;
        if (!me) return;
        set((s) => ({ queueSync: { ...s.queueSync, status: "loading", message: null } }));
        await loadPrivate(me);
      },
      setPlayer: (p) => set((s) => ({ player: { ...s.player, ...p } })),
      openNumberPad: (numberPadOpen) => set({ numberPadOpen }),
      openQueue: (queueOpen) => set({ queueOpen }),
      setNotices: (notices) => set({ notices }),
      markNoticesRead: async (ids) => {
        if (!get().me || ids.length === 0) return;
        const notices = await apiFetch<Notice[]>("/api/me/notifications", { json: { ids } });
        set({ notices });
      },
    }),
    {
      name: "singit-v4",
      storage: createJSONStorage(() => (typeof window === "undefined" ? undefined : window.localStorage) as Storage),
      // SSR과 첫 클라이언트 렌더를 일치시키기 위해 마운트 후 수동 복원(ClientBoot)
      skipHydration: true,
      // 화면 선호와 로그인 전 예약 목록만 저장한다(로그인하면 예약 목록은 서버에 저장)
      partialize: (s) => ({ selectedSongId: s.selectedSongId, filter: s.filter, queue: s.me ? [] : s.queue }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        return {
          ...current,
          selectedSongId: typeof p.selectedSongId === "string" ? p.selectedSongId : current.selectedSongId,
          filter: typeof p.filter === "string" ? p.filter : current.filter,
          queue: Array.isArray(p.queue) ? p.queue.filter((x) => typeof x === "string").slice(0, QUEUE_LIMIT) : current.queue,
        };
      },
    },
  ),
);

/** 로그인 사용자의 예약 목록·알림. 로그인 전에 담아 둔 예약 목록은 서버 목록이 비어 있으면 옮긴다.
 *  서버 목록을 불러오지 못하면 빈 목록으로 여기지 않고 load-error로 둔다(그 상태로 저장하면 기존 예약을 덮어씀). */
async function loadPrivate(me: Me, guestQueue: string[] = []) {
  const gen = queueGen;
  const readQueue = async () => {
    for (;;) {
      const seen = staleSettled.get(me.id);
      const r = await apiFetch<{ songIds: string[] }>("/api/me/queue").catch(() => null);
      // 읽는 사이 이 계정의 이전 저장이 끝났으면 읽은 목록이 옛것일 수 있다: 다시 읽는다
      if (!r || gen !== queueGen || staleSettled.get(me.id) === seen) return r;
    }
  };
  const [q, notices] = await Promise.all([readQueue(), apiFetch<Notice[]>("/api/me/notifications").catch(() => null)]);
  // 그사이 로그아웃·계정 전환(같은 계정 재로그인 포함)이 있었으면 이 결과는 버린다
  if (gen !== queueGen || useStore.getState().me?.id !== me.id) return;
  if (notices) useStore.setState({ notices });
  if (!q) {
    useStore.setState({ queueSync: { status: "load-error", message: "예약 목록을 불러오지 못했어요. 연결을 확인하고 다시 불러와 주세요.", saved: null } });
    return;
  }
  const ops = pendingOps;
  resetQueueSync();
  savedUncertain = false;
  useStore.setState({ queue: q.songIds, queueSync: { status: "idle", message: null, saved: q.songIds } });
  if (ops.length > 0) {
    // 불러오는 동안 누른 예약을 서버 목록 위에 적용하고 저장한다
    useStore.setState({ queue: applyOps(q.songIds, ops) });
    queueDirty = true;
    await flushQueue();
    return;
  }
  if (q.songIds.length === 0 && guestQueue.length > 0) {
    // 로그인 전에 담은 목록을 옮긴다. 실패하면 저장 실패로 알린다
    useStore.setState({ queue: guestQueue.slice(0, QUEUE_LIMIT) });
    queueDirty = true;
    await flushQueue();
  }
}

export const songById = (songs: Song[], id: string | null | undefined) => songs.find((s) => s.id === id);
/** 캐시에 있는 공개 프로필. 렌더 중에는 useUser를 쓰면 사용자 정보가 늦게 도착해도 다시 그린다. */
export const userById = (id: string) => useStore.getState().users[id];
export const useUser = (id: string | null | undefined) => useStore((s) => (id ? s.users[id] : undefined));
export const useLoggedIn = () => useStore((s) => !!s.me);
