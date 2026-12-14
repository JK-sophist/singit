import { Suspense } from "react";
import { ChallengeDetailView } from "@/components/pages/ChallengeViews";

// Cache Components는 최소 하나의 경로를 미리 만들어야 한다. 실제 데이터는 화면에서 API로 불러온다.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function ChallengePage({ params }: PageProps<"/challenges/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <ChallengeDetailView params={params} />
    </Suspense>
  );
}
