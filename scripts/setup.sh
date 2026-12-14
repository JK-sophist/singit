#!/usr/bin/env bash
# SINGIT 설치 스크립트 (Phase 2) — 반복 실행 가능.
# 1) Node 의존성  2) .env(처음 한 번, 무작위 비밀값)  3) PostgreSQL 컨테이너  4) Prisma 클라이언트·마이그레이션  5) 시연 데이터
# 외부 API 키·유료 클라우드는 필요하지 않다. Docker와 FFmpeg(ffprobe)가 필요하다.
set -euo pipefail
cd "$(dirname "$0")/.."

need_major=22
need_minor=12
if ! command -v node >/dev/null 2>&1; then
  echo "[setup] Node.js가 없습니다. Node.js ${need_major}.${need_minor} 이상 LTS를 설치하세요 (권장: nvm)." >&2
  exit 1
fi
ver=$(node -p 'process.versions.node')
major=${ver%%.*}; rest=${ver#*.}; minor=${rest%%.*}
if (( major < need_major || (major == need_major && minor < need_minor) )); then
  echo "[setup] Node.js $ver 는 지원하지 않습니다. ${need_major}.${need_minor} 이상이 필요합니다." >&2
  exit 1
fi
echo "[setup] Node.js $ver, npm $(npm -v)"

if [ -f package-lock.json ]; then
  # lockfile과 node_modules가 이미 일치하면 건너뛴다
  if [ -d node_modules ] && [ node_modules/.package-lock.json -nt package-lock.json ]; then
    echo "[setup] 의존성이 최신입니다."
  else
    echo "[setup] npm ci"
    npm ci --no-audit --no-fund
  fi
else
  npm install --no-audit --no-fund
fi

echo "[setup] Playwright Chromium 확인"
npx playwright install chromium
echo "[setup] 참고: Chromium 실행에 필요한 OS 라이브러리가 없다면 관리자 권한으로 다음을 실행하세요:"
echo "        sudo npx playwright install-deps chromium"

if [ ! -f demo/media/tone-1005.mp3 ]; then
  bash scripts/gen-test-tones.sh
fi

for bin in docker ffprobe; do
  command -v "$bin" >/dev/null 2>&1 || { echo "[setup] $bin 이 필요합니다. (Ubuntu: sudo apt install ffmpeg / Docker 설치 문서 참고)" >&2; exit 1; }
done

# .env: 없을 때만 만든다. 이미 있으면 값을 바꾸지 않는다(비밀값 재생성으로 기존 DB 접속이 끊기지 않게).
if [ ! -f .env ]; then
  node -e '
    const c = require("node:crypto");
    const r = (n) => c.randomBytes(n).toString("base64url");
    const pw = r(24), port = 55432;
    const lines = [
      "# 자동 생성(scripts/setup.sh). 커밋 금지. 값 설명은 .env.example",
      `SINGIT_DB_PASSWORD=${pw}`,
      `SINGIT_DB_PORT=${port}`,
      `DATABASE_URL=postgresql://singit:${pw}@127.0.0.1:${port}/singit`,
      `TEST_DATABASE_URL=postgresql://singit:${pw}@127.0.0.1:${port}/singit_test`,
      "STORAGE_DRIVER=local",
      "STORAGE_LOCAL_DIR=./var/uploads",
      "SINGIT_DEMO_MODE=true",
      `SINGIT_DEMO_PASSWORD=${r(12)}`,
      "",
    ];
    require("node:fs").writeFileSync(".env", lines.join("\n"), { mode: 0o600 });
  '
  echo "[setup] .env 생성(권한 600). 시연 계정 비밀번호는 .env의 SINGIT_DEMO_PASSWORD"
fi

bash scripts/db.sh up
npx prisma generate >/dev/null
echo "[setup] Prisma 클라이언트 생성"
bash scripts/db.sh migrate
if grep -qE '^SINGIT_DEMO_MODE=true' .env; then
  bash scripts/db.sh seed-demo
fi

mkdir -p .run var
echo "[setup] 완료. 실행: bash scripts/start.sh"
