import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
// Pretendard 동적 서브셋: 화면에 쓰인 글자 범위만 내려받음 (OFL-1.1)
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { ClientBoot } from "@/components/ClientBoot";
import { Dock } from "@/components/Dock";
import { NumberPad } from "@/components/NumberPad";
import { QueueSheet } from "@/components/QueueSheet";

// 레트로 서체는 곡 번호 등 일부에만 사용 (Galmuri, OFL-1.1)
const galmuri = localFont({
  src: "../../node_modules/galmuri/dist/Galmuri11-Bold.woff2",
  variable: "--font-galmuri",
  display: "swap",
  weight: "700",
});

export const metadata: Metadata = {
  title: { default: "SINGIT 싱잇 (시연)", template: "%s | SINGIT (시연)" },
  description: "창작자의 곡을 찾아 내 목소리로 커버하는 노래 선곡기. Phase 1 시연 프로토타입.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#c7cdd4",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={galmuri.variable}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-yellow focus:px-3 focus:py-2 focus:font-bold">
          본문으로 건너뛰기
        </a>
        <ClientBoot />
        <AppHeader />
        <main id="main">{children}</main>
        <Dock />
        <NumberPad />
        <QueueSheet />
      </body>
    </html>
  );
}
