#!/usr/bin/env bash
# SINGIT 전체 검사: lint → typecheck → build → Playwright(단위 + 브라우저).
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

step lint npm run lint
step typecheck npm run typecheck
step build npm run build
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
