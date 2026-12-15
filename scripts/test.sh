#!/usr/bin/env bash
# SINGIT 전체 검사: lint → typecheck → build → 검사용 DB 준비 → Playwright(단위 + API + 브라우저).
# 브라우저·API 검사는 검사용 DB(기본 singit_test)와 저장소(기본 var/uploads-test)만 쓰고 시작 시 비운다. 개발 DB(singit)는 건드리지 않는다.
# 기존 검사 DB를 보존하려면 다른 검사 DB로: TEST_DATABASE_URL=…/singit_이름_test TEST_STORAGE_DIR=./var/uploads-이름-test bash scripts/test.sh
# 하나라도 실패하면 0이 아닌 종료코드로 끝난다. 결과 요약은 .run/test-summary.txt
set -uo pipefail
cd "$(dirname "$0")/.."
# 검사용 빌드는 .next-test에 만든다. 실행 중인 서버가 쓰는 .next를 덮어쓰지 않기 위해서다.
export SINGIT_DIST_DIR=${SINGIT_DIST_DIR:-.next-test}
mkdir -p .run
SUMMARY=.run/test-summary.txt
: >"$SUMMARY"
status=0

step() {
  local name=$1; shift
  echo "=== $name"
  if "$@"; then
    echo "PASS $name" | tee -a "$SUMMARY"
  else
    echo "FAIL $name" | tee -a "$SUMMARY"
    status=1
  fi
}

[ -f .env ] || { echo "[test] .env가 없습니다. 먼저 bash scripts/setup.sh 를 실행하세요." >&2; exit 1; }
[ -d src/generated/prisma ] || npx prisma generate >/dev/null
step lint npm run lint
step typecheck npm run typecheck
step build npm run build
step db bash scripts/db.sh up
step migrate-test bash scripts/db.sh migrate-test
if [ $status -eq 0 ]; then
  E2E_PORT=${E2E_PORT:-3100}
  if (ss -ltnH "sport = :$E2E_PORT" 2>/dev/null | grep -q .); then
    echo "FAIL e2e (포트 $E2E_PORT 사용 중)" | tee -a "$SUMMARY"; status=1
  else
    step playwright env E2E_PORT="$E2E_PORT" npx playwright test
  fi
else
  echo "SKIP playwright (앞 단계 실패)" | tee -a "$SUMMARY"
fi
echo "=== 요약"; cat "$SUMMARY"
exit $status
