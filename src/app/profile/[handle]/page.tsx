import { Suspense } from "react";
import { users } from "@/lib/demo/fixtures";
import { ProfileView } from "@/components/pages/AccountViews";

export function generateStaticParams() {
  return users.map((u) => ({ handle: u.handle }));
}

export default function ProfilePage({ params }: PageProps<"/profile/[handle]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center">불러오는 중…</p>}>
      <ProfileView params={params} />
    </Suspense>
  );
}
