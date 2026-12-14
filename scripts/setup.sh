#!/usr/bin/env bash
# SINGIT Phase 1 설치 스크립트 — 반복 실행 가능. 현재 단계(프론트엔드 프로토타입) 의존성만 설치한다.
# DB, 인증, 클라우드 키는 필요하지 않다.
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

if [ ! -f public/demo-audio/tone-1005.mp3 ]; then
  bash scripts/gen-test-tones.sh
fi

mkdir -p .run
echo "[setup] 완료. 실행: bash scripts/start.sh"
