import type { Metadata } from "next";
import { LegalView } from "@/components/pages/LegalView";

export const metadata: Metadata = { title: "개인정보 안내" };

export default function PrivacyPage() {
  return <LegalView doc="privacy" />;
}
