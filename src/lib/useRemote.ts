"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { ApiClientError, apiFetch } from "./api";
import { useStore, type Bundle } from "./store";

export type RemoteStatus = "loading" | "ok" | "not-found" | "unauthorized" | "error";

/**
 * 화면에 들어올 때 API를 불러오고(키가 바뀌면 다시) 결과를 돌려준다.
 * merge=true면 응답 묶음(songs·covers·challenges·users)을 전역 캐시에도 넣는다.
 * 로그인 상태가 바뀌면 다시 불러온다.
 */
export function useRemote<T>(path: string | null, opts: { merge?: (data: T) => Bundle | null } = {}) {
  const meId = useStore((s) => s.me?.id ?? null);
  const hydrated = useStore((s) => s.hydrated);
  const [state, setState] = useState<{ path: string | null; status: RemoteStatus; data: T | null; error: string }>({
    path: null,
    status: "loading",
    data: null,
    error: "",
  });
  const [tick, setTick] = useState(0);
  // 최신 merge 함수를 쓰되, 바뀌었다고 다시 불러오지는 않는다
  const mergeInto = useEffectEvent((data: T) => {
    const b = opts.merge?.(data);
    if (b) useStore.getState().merge(b);
  });

  useEffect(() => {
    if (!path || !hydrated) return;
    const ctrl = new AbortController();
    apiFetch<T>(path, { signal: ctrl.signal })
      .then((data) => {
        mergeInto(data);
        setState({ path, status: "ok", data, error: "" });
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        const st: RemoteStatus =
          e instanceof ApiClientError ? (e.status === 404 ? "not-found" : e.status === 401 ? "unauthorized" : "error") : "error";
        setState({ path, status: st, data: null, error: e instanceof ApiClientError ? e.message : "잠시 후 다시 시도해 주세요." });
      });
    return () => ctrl.abort();
  }, [path, hydrated, meId, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  // 다른 키의 이전 결과는 보여 주지 않는다
  const current = state.path === path ? state : { path, status: "loading" as RemoteStatus, data: null, error: "" };
  return { ...current, reload, setData: (data: T) => setState({ path, status: "ok", data, error: "" }) };
}
