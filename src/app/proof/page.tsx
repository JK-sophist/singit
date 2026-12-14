import type { Metadata } from "next";
import { ProofView } from "@/components/pages/ProofAdminViews";

export const metadata: Metadata = { title: "등록시점 증명" };

export default function ProofPage() {
  return <ProofView />;
}
