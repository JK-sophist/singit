import { Suspense } from "react";
import type { Metadata } from "next";
import { ExploreView } from "@/components/pages/ExploreView";

export const metadata: Metadata = { title: "탐색" };

export default function ExplorePage() {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <ExploreView />
    </Suspense>
  );
}
