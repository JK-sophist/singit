import type { Metadata } from "next";
import { AdminView } from "@/components/pages/ProofAdminViews";

export const metadata: Metadata = { title: "운영자 관리" };

export default function AdminPage() {
  return <AdminView />;
}
