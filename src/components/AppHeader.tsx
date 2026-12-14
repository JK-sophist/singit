"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";

export function AppHeader() {
  const me = useStore((s) => s.me);
  const unread = useStore((s) => s.notices.filter((n) => !n.read).length);
  const hydrated = useStore((s) => s.hydrated);
  const demoMode = useStore((s) => s.demoMode);

  return (
    <header className="sticky top-0 z-30 h-[var(--header-h)] bg-silver/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-3 lg:px-8">
        <div className="flex items-center gap-2">
          <Link href="/" className="text-[22px] font-black leading-none tracking-[-0.02em] text-ink lg:text-[28px]" aria-label="SINGIT 홈">
            SINGIT
          </Link>
          {demoMode && (
            <span className="tag-demo" title="시연 모드로 실행 중이에요. 시연 데이터가 함께 보이고, 결제와 외부 타임스탬프는 연동되지 않았어요." data-testid="demo-tag">
              DEMO
            </span>
          )}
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
          {me ? (
            <Link href="/my" className="rounded-md px-2 py-2.5 hover:bg-silver-lo/40" data-testid="header-me">
              {me.name}
            </Link>
          ) : (
            <Link href="/login" className="rounded-md px-2 py-2.5 hover:bg-silver-lo/40" aria-busy={!hydrated}>
              로그인
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
