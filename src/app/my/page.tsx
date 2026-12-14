import type { Metadata } from "next";
import { MyView } from "@/components/pages/AccountViews";

export const metadata: Metadata = { title: "MY" };

export default function MyPage() {
  return <MyView />;
}
