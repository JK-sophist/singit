import { Suspense } from "react";
import { SongDetailView } from "@/components/pages/SongDetailView";

// Cache Components는 최소 하나의 경로를 미리 만들어야 한다. 실제 데이터는 화면에서 API로 불러온다.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function SongPage({ params }: PageProps<"/songs/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">곡 정보를 불러오는 중…</p>}>
      <SongDetailView params={params} />
    </Suspense>
  );
}
