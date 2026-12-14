"use client";

import { useSyncExternalStore } from "react";

/**
 * 마감 판단용 현재 시각(ms). 렌더 중 Date.now() 직접 호출을 피하고 30초마다 갱신한다.
 * 서버 렌더에서는 0을 돌려주고, 하이드레이션 뒤 실제 시각으로 다시 그린다.
 * 제출·전이 같은 결정은 이벤트 핸들러에서 Date.now()로 다시 검사한다.
 */
const STEP = 30_000;

function subscribe(cb: () => void) {
  const t = setInterval(cb, STEP);
  return () => clearInterval(t);
}

const getSnapshot = () => Math.floor(Date.now() / 1000) * 1000;
const getServerSnapshot = () => 0;

export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** 이벤트 핸들러(제출·상태 전이) 안에서 최신 시각으로 다시 검사할 때 쓴다. 렌더 중에는 useNow를 쓴다. */
export const eventNow = () => Date.now();
