import type { Metadata } from "next";
import { WithdrawView } from "@/components/pages/AccountSecurityViews";

export const metadata: Metadata = { title: "회원 탈퇴" };

export default function WithdrawPage() {
  return <WithdrawView />;
}
