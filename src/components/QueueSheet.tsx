"use client";

import { usePathname, useRouter } from "next/navigation";
import { isPublic } from "@/lib/domain";
import { songById, useStore } from "@/lib/store";
import { QueueSyncNotice } from "./QueueSyncNotice";
import { Sheet } from "./Sheet";

export function QueueSheet() {
  const open = useStore((s) => s.queueOpen);
  const setOpen = useStore((s) => s.openQueue);
  const queue = useStore((s) => s.queue);
  const songs = useStore((s) => s.songs);
  const remove = useStore((s) => s.removeFromQueue);
  // 서버 목록을 불러오지 못했으면 '예약 없음'이라고 말하지 않는다
  const loadError = useStore((s) => !!s.me && s.queueSync.status === "load-error");
  const selectSong = useStore((s) => s.selectSong);
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={`예약 ${queue.length}곡`} testId="queue-sheet">
      <QueueSyncNotice variant="sheet" />
      <p className="mb-3 text-[14px] text-muted-blue">예약은 나중에 부를 곡을 모아 두는 내 선곡 목록이에요. 일정 예약이나 결제가 아니에요.</p>
      {loadError ? null : queue.length === 0 ? (
        <p className="rounded-md border border-blue-line px-4 py-6 text-center text-[16px]">
          아직 예약한 곡이 없어요.
          <br />
          목록에서 곡을 고르고 플레이어의 <b>예약</b>을 눌러 보세요.
        </p>
      ) : (
        <ol className="divide-y divide-blue-line">
          {queue.map((id, i) => {
            const s = songById(songs, id);
            if (!s) return null;
            return (
              <li key={id} className="flex items-center gap-3 py-2.5">
                <span className="font-retro w-6 text-[14px] text-muted-blue">{i + 1}</span>
                <span className="font-retro text-[18px]">{s.number}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{s.title}</span>
                  {!isPublic(s) && <span className="block text-[13px] text-yellow">게시중단되었거나 비공개가 되어 들을 수 없어요</span>}
                </span>
                {isPublic(s) && (
                  <button
                    type="button"
                    className="min-h-[40px] rounded-md border border-white px-3 text-[14px] font-bold hover:bg-blue-deep"
                    onClick={() => {
                      selectSong(id);
                      setOpen(false);
                      if (pathname !== "/") router.push("/");
                    }}
                  >
                    선택
                  </button>
                )}
                <button type="button" className="min-h-[40px] rounded-md px-2 text-[14px] font-semibold text-yellow underline underline-offset-4" onClick={() => remove(id)} aria-label={`${s.title} 예약 빼기`}>
                  빼기
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}
