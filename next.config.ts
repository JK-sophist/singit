import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// 콘텐츠 보안 정책: 모든 리소스는 같은 출처만. 외부 SNS 영상은 새 창 링크로만 열고 삽입하지 않는다.
// 스크립트 nonce는 정적 생성과 맞지 않아 'unsafe-inline'을 쓴다(Next.js 공식 안내의 '논스 없이' 방식).
// upgrade-insecure-requests는 넣지 않는다: 같은 네트워크 기기에서 http로 확인하는 운영 방식(D-13)과 맞지 않음.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "media-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  // 배포 이미지(deploy/Dockerfile)에서만 실행에 필요한 파일만 모은 출력을 만든다
  ...(process.env.SINGIT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // scripts/test.sh는 SINGIT_DIST_DIR=.next-test로 빌드해, 실행 중인 start.sh 서버(.next)를 건드리지 않는다
  distDir: process.env.SINGIT_DIST_DIR || ".next",
  // 시연 캡처에 개발 표시기가 섞이지 않도록 끔
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
