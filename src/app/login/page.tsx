import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginView } from "@/components/pages/AccountViews";

export const metadata: Metadata = { title: "로그인" };

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <LoginView />
    </Suspense>
  );
}
