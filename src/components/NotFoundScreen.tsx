"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { PageScreen } from "./ui";

export function NotFoundScreen({ children }: { children?: ReactNode }) {
  return (
    <PageScreen title="찾을 수 없어요" meta={children ?? "주소가 바뀌었거나 없는 화면이에요."}>
      <div className="flex flex-wrap gap-2">
        <Link href="/" className="btn-key">
          홈으로
        </Link>
        <Link href="/explore" className="btn-key">
          곡 찾기
        </Link>
      </div>
    </PageScreen>
  );
}
