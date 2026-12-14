import { Suspense } from "react";
import { songs } from "@/lib/demo/fixtures";
import { SongDetailView } from "@/components/pages/SongDetailView";

export function generateStaticParams() {
  return songs.map((s) => ({ id: s.id }));
}

export default function SongPage({ params }: PageProps<"/songs/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">곡 정보를 불러오는 중…</p>}>
      <SongDetailView params={params} />
    </Suspense>
  );
}
