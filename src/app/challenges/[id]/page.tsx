import { Suspense } from "react";
import { challenges } from "@/lib/demo/fixtures";
import { ChallengeDetailView } from "@/components/pages/ChallengeViews";

export function generateStaticParams() {
  return challenges.map((c) => ({ id: c.id }));
}

export default function ChallengePage({ params }: PageProps<"/challenges/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <ChallengeDetailView params={params} />
    </Suspense>
  );
}
