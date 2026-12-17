import type { Metadata } from "next";
import { PasswordResetView } from "@/components/pages/AccountSecurityViews";

export const metadata: Metadata = { title: "비밀번호 재설정", referrer: "no-referrer" };

export default function PasswordResetPage() {
  return <PasswordResetView />;
}
