# SINGIT 실증 배포 이미지. 빌드: bash scripts/pilot.sh build
# 대상: app(실행용, 루트 아님) / tools(마이그레이션·운영자 생성·배포 전 점검)
FROM node:26-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apk add --no-cache ffmpeg

FROM base AS tools
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# prisma version: 마이그레이션 엔진을 이미지 안에 미리 받아 둔다(실행 때 인터넷 불필요)
RUN npx prisma generate && npx prisma version >/dev/null
USER node

FROM tools AS build
USER root
ENV SINGIT_STANDALONE=1
RUN npm run build

FROM base AS app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# 이름 있는 볼륨은 처음 만들 때 이 폴더의 소유자를 물려받는다
RUN mkdir -p /data/uploads && chown -R node:node /data /app/.next
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
