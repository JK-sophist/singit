import type { Metadata } from "next";
import { ChallengeNewView } from "@/components/pages/ChallengeViews";

export const metadata: Metadata = { title: "챌린지 만들기" };

export default function NewChallengePage() {
  return <ChallengeNewView />;
}
