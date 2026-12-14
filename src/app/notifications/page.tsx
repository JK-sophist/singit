import type { Metadata } from "next";
import { NotificationsView } from "@/components/pages/AccountViews";

export const metadata: Metadata = { title: "알림" };

export default function NotificationsPage() {
  return <NotificationsView />;
}
