"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";

/**
 * 예약 목록 저장 실패 안내(검수 P2-03). 실패를 성공처럼 보이게 하지 않는다.
 * - error: 화면의 예약 목록이 서버에 저장되지 않았다 → 다시 시도 / 저장된 목록으로 되돌리기
 * - load-error: 서버 목록을 불러오지 못했다 → 다시 불러오기(그 전에는 예약을 바꾸지 않는다)
 * variant="dock": 하단 플레이어 위 띠, variant="sheet": 예약 목록 안
 */
export function QueueSyncNotice({ variant }: { variant: "dock" | "sheet" }) {
  const sync = useStore((s) => s.queueSync);
  const me = useStore((s) => s.me);
  const retry = useStore((s) => s.retryQueueSave);
  const revert = useStore((s) => s.revertQueue);
  const reload = useStore((s) => s.reloadQueue);
  if (!me) return null;
  if (variant === "sheet" && sync.status === "saving") {
    return (
      <p role="status" className="mb-3 text-[14px] font-semibold text-muted-blue" data-testid="queue-saving">
        예약 목록을 저장하는 중…
      </p>
    );
  }
  if (sync.status !== "error" && sync.status !== "load-error") return null;
  const loadError = sync.status === "load-error";
  const loginExpired = !loadError && sync.message?.includes("로그인");
  const box =
    variant === "dock"
      ? "absolute inset-x-0 bottom-full border-t-2 border-yellow bg-ink px-3 py-2 lg:px-6"
      : "mb-3 rounded-md border-2 border-yellow px-3 py-2.5";
  return (
    <div className={box} data-testid={`queue-sync-${variant}`}>
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-1.5">
        <p role="alert" className="min-w-0 flex-1 text-[14px] font-bold leading-snug text-yellow">
          {sync.message}
          {!loadError && <span className="block text-[13px] font-semibold text-white">지금 보이는 예약 목록은 아직 저장되지 않았어요.</span>}
        </p>
        <div className="flex shrink-0 gap-2">
          {loadError ? (
            <button type="button" className="btn-pill-dark" onClick={() => void reload()} data-testid={`queue-reload-${variant}`}>
              다시 불러오기
            </button>
          ) : (
            <>
              {loginExpired && (
                <Link href="/login?next=/" className="btn-pill-dark">
                  다시 로그인
                </Link>
              )}
              <button type="button" className="btn-pill-dark" onClick={retry} data-testid={`queue-retry-${variant}`}>
                다시 시도
              </button>
              {sync.saved && (
                <button type="button" className="btn-pill-dark" onClick={revert} data-testid={`queue-revert-${variant}`}>
                  되돌리기
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
