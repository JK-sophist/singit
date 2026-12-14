"use client";

import Link from "next/link";
import { notices } from "@/lib/demo/fixtures";
import { useStore, userById } from "@/lib/store";
import { DEMO_ME_ID } from "@/lib/demo/fixtures";

export function AppHeader() {
  const loggedIn = useStore((s) => s.loggedIn);
  const readIds = useStore((s) => s.readNoticeIds);
  const hydrated = useStore((s) => s.hydrated);
  const unread = hydrated ? notices.filter((n) => !readIds.includes(n.id)).length : 0;
  const me = userById(DEMO_ME_ID);

  return (
    <header className="sticky top-0 z-30 h-[var(--header-h)] bg-silver/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-3 lg:px-8">
        <div className="flex items-center gap-2">
          <Link href="/" className="text-[22px] font-black leading-none tracking-[-0.02em] text-ink lg:text-[28px]" aria-label="SINGIT 홈">
            SINGIT
          </Link>
          <span className="tag-demo" title="Phase 1 시연용 프로토타입이에요. 입력한 내용은 이 브라우저에만 저장되고 서버로 보내지 않아요. 알림도 실제로 보내지 않아요.">DEMO</span>
        </div>
        <nav aria-label="계정과 검색" className="flex items-center gap-1 text-[15px] font-semibold text-ink">
          <Link href="/explore?focus=search" className="rounded-md px-2 py-2.5 hover:bg-silver-lo/40">
            검색
          </Link>
          <Link href="/notifications" className="relative rounded-md px-2 py-2.5 hover:bg-silver-lo/40">
            알림
            {unread > 0 && (
              <span className="absolute right-0.5 top-1.5 h-2 w-2 rounded-full bg-red" aria-label={`읽지 않은 알림 ${unread}개`} />
            )}
          </Link>
          {loggedIn ? (
            <Link href="/my" className="rounded-md px-2 py-2.5 hover:bg-silver-lo/40">
              {me?.name}
            </Link>
          ) : (
            <Link href="/login" className="rounded-md px-2 py-2.5 hover:bg-silver-lo/40">
              로그인
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
