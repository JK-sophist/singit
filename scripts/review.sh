#!/usr/bin/env bash
# 검수용 서버: 현재 소스를 .next-review에 따로 빌드해 127.0.0.1에서 실행한다.
# 실행 중인 기본 서버(.next, 3000)를 멈추거나 덮어쓰지 않으므로, 기존 서버를 유지한 채 수정본을 검수할 수 있다.
# 사용: bash scripts/review.sh [포트]   (기본 3001)
#       bash scripts/review.sh stop
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = "stop" ]; then
  SINGIT_INSTANCE=review exec bash scripts/stop.sh
fi
SINGIT_INSTANCE=review SINGIT_DIST_DIR=.next-review HOST=127.0.0.1 exec bash scripts/start.sh "${1:-3001}"
