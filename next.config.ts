import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
