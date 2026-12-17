#!/usr/bin/env bash
# 개발 서버(.env)의 메일 발송 등록. 실증 구성은 bash scripts/pilot.sh mail …
#   bash scripts/mail.sh register | status | off | test --to 주소
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "[mail] .env가 없습니다. 먼저 bash scripts/setup.sh" >&2; exit 1; }
if [ "${1:-}" = test ]; then exec npx tsx --env-file=.env scripts/mail.ts "$@"; fi
exec npx tsx scripts/mail.ts "${1:-}" --file .env "${@:2}"
