import type { Metadata } from "next";
import { LegalView } from "@/components/pages/LegalView";

export const metadata: Metadata = { title: "이용약관" };

export default function TermsPage() {
  return <LegalView doc="terms" />;
}
