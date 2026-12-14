import type { Metadata } from "next";
import { UploadView } from "@/components/pages/UploadView";

export const metadata: Metadata = { title: "곡 등록" };

export default function UploadPage() {
  return <UploadView />;
}
