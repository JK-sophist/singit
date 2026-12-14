import { Suspense } from "react";
import { songs } from "@/lib/demo/fixtures";
import { SingView } from "@/components/pages/SingView";

export function generateStaticParams() {
  return songs.map((s) => ({ id: s.id }));
}

export default function SingPage({ params }: PageProps<"/songs/[id]/sing">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <SingView params={params} />
    </Suspense>
  );
}
