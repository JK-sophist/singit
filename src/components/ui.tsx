"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { CHALLENGE_STATUS_LABEL } from "@/lib/domain";
import type { ChallengeStatus } from "@/lib/types";

/** 서브 화면 공통 틀: 갈색 제목 화면 + 본문. 홈과 같은 선곡기 부품을 쓴다. */
export function PageScreen({
  title,
  eyebrow,
  meta,
  back = true,
  aside,
  children,
  wide = false,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  meta?: ReactNode;
  back?: boolean;
  aside?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const router = useRouter();
  return (
    <div className={`page-pad-bottom mx-auto px-2.5 pt-0.5 sm:px-5 lg:px-8 ${wide ? "max-w-[1280px]" : "max-w-[960px]"}`}>
      <div className="machine-screen">
        <div className="rounded-[9px] bg-brown px-4 pb-4 pt-3 text-white lg:px-8 lg:pb-7 lg:pt-6">
          {(back || aside) && (
          <div className="flex min-h-[32px] items-center justify-between gap-2">
            {back ? (
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
                className="-ml-2 inline-flex min-h-[44px] items-center gap-0.5 rounded px-1 text-[15px] font-semibold text-cream hover:text-white"
              >
                <ChevronLeft aria-hidden size={20} /> 뒤로
              </button>
            ) : (
              <span />
            )}
            {aside}
          </div>
          )}
          {eyebrow && <div className="mt-1 text-[15px] lg:text-[18px]">{eyebrow}</div>}
          <h1 className="mt-0.5 text-balance text-[26px] font-extrabold leading-tight tracking-[-0.01em] lg:text-[40px]">{title}</h1>
          {meta && <div className="mt-1.5 text-[16px] leading-snug text-white lg:text-[18px]">{meta}</div>}
        </div>
      </div>
      <div className="mt-3 lg:mt-5">{children}</div>
    </div>
  );
}

/** 검정 프레임 안 파란 목록 판 */
export function BluePanel({ title, count, children, action, id }: { title?: ReactNode; count?: number | string; children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <section className="machine-screen mb-3 lg:mb-5" aria-labelledby={id}>
      <div className="rounded-[9px] bg-blue px-3 pb-3 pt-3 text-white lg:px-6 lg:pb-5 lg:pt-5">
        {title && (
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 id={id} className="text-[16px] font-extrabold text-yellow lg:text-[18px]">
              {title} {count !== undefined && <span className="text-[14px] font-semibold text-muted-blue">{count}</span>}
            </h2>
            {action}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

export function Paper({ children, className = "", as: As = "section", ...rest }: { children: ReactNode; className?: string; as?: "section" | "div" | "form"; [k: string]: unknown }) {
  return (
    <As className={`paper mb-3 p-4 lg:mb-5 lg:p-6 ${className}`} {...rest}>
      {children}
    </As>
  );
}

export function PaperTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-3 text-[18px] font-extrabold lg:text-[20px]">
      {children}
    </h2>
  );
}

/** 서버에서 화면 데이터를 불러오는 동안 */
export function LoadingScreen({ text = "불러오는 중…" }: { text?: string }) {
  return (
    <p className="p-6 text-center text-[16px]" role="status" data-testid="loading">
      {text}
    </p>
  );
}

/** 로그인이 필요한 기능 자리에 보여 주는 안내. 로그인 후 지금 화면으로 돌아온다. */
export function LoginRequired({ children, next }: { children: ReactNode; next: string }) {
  return (
    <div className="rounded-md border-[1.5px] border-ink bg-paper px-3 py-3 text-[15px]" data-testid="login-required">
      <p className="font-semibold">{children}</p>
      <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn-cta mt-3 w-full" data-testid="login-required-link">
        로그인하고 계속하기
      </Link>
    </div>
  );
}

/** 시연 안내 띠: 데모 데이터와 저장 범위를 분명히 한다 */
export function DemoNote({ children }: { children: ReactNode }) {
  return (
    <p className="mb-3 flex items-start gap-2 rounded-md border-[1.5px] border-ink bg-yellow px-3 py-2 text-[14px] font-semibold leading-snug text-ink lg:mb-5">
      <span className="mt-[1px] shrink-0 rounded bg-ink px-1.5 text-[11px] font-extrabold leading-[18px] text-yellow">DEMO</span>
      <span>{children}</span>
    </p>
  );
}

const STATUS_STYLE: Record<ChallengeStatus, string> = {
  draft: "bg-silver text-ink",
  open: "bg-yellow text-ink",
  closed: "bg-white text-blue",
  selected: "bg-red text-white",
  cancelled: "bg-ink-2 text-muted-ink",
};

export function StatusPill({ status }: { status: ChallengeStatus }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded px-2 py-0.5 text-[13px] font-extrabold ${STATUS_STYLE[status]}`} data-status={status}>
      {CHALLENGE_STATUS_LABEL[status]}
    </span>
  );
}

export function RowLink({ href, children, testId }: { href: string; children: ReactNode; testId?: string }) {
  return (
    <Link href={href} className="flex min-h-[56px] items-center gap-3 py-3 pl-2 pr-1 hover:bg-[#163c9e]" data-testid={testId}>
      {children}
    </Link>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-2 py-8 text-center text-[16px] text-white">
      <p>{children}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { key: T; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="hscroll mb-3 flex gap-2 pb-1 lg:mb-5">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          aria-pressed={value === it.key}
          onClick={() => onChange(it.key)}
          className={`inline-flex min-h-[44px] shrink-0 items-center rounded-lg border-[1.5px] border-ink px-3.5 text-[15px] font-bold ${
            value === it.key ? "bg-ink text-white" : "bg-white text-ink hover:bg-paper"
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
