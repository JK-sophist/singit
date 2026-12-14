#!/usr/bin/env bash
# 운영자 계정 관리. 예: bash scripts/admin.sh create --email ops@example.com --handle ops_kim --name 김운영
#                      bash scripts/admin.sh promote --email someone@example.com
set -euo pipefail
cd "$(dirname "$0")/.."
exec npx tsx --env-file-if-exists=.env scripts/create-admin.ts "$@"
