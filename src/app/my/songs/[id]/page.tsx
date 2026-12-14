import type { Metadata } from "next";
import { Suspense } from "react";
import { MySongView } from "@/components/pages/AccountViews";

export const metadata: Metadata = { title: "내 곡 관리" };

// Cache Components는 최소 하나의 경로를 미리 만들어야 한다. 실제 데이터는 화면에서 API로 불러온다.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function MySongPage({ params }: PageProps<"/my/songs/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <MySongView params={params} />
    </Suspense>
  );
}
