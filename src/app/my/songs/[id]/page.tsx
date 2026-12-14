import type { Metadata } from "next";
import { Suspense } from "react";
import { songs } from "@/lib/demo/fixtures";
import { MySongView } from "@/components/pages/AccountViews";

export const metadata: Metadata = { title: "내 곡 관리" };

export function generateStaticParams() {
  return songs.map((s) => ({ id: s.id }));
}

export default function MySongPage({ params }: PageProps<"/my/songs/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <MySongView params={params} />
    </Suspense>
  );
}
