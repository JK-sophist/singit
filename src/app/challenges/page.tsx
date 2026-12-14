import type { Metadata } from "next";
import { ChallengeListView } from "@/components/pages/ChallengeViews";

export const metadata: Metadata = { title: "챌린지" };

export default function ChallengesPage() {
  return <ChallengeListView />;
}
