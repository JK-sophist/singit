#!/usr/bin/env bash
# SINGIT 실증 배포(컨테이너) 관리. 개발 서버(start.sh)·개발 DB와 완전히 분리된다.
#   init      deploy/.env 생성(무작위 DB 비밀번호, 이미 있으면 유지)
#   build     이미지 만들기
#   up        시작(마이그레이션 → 앱 → HTTPS 프록시)
#   down      중지(데이터 볼륨은 유지. 지우는 명령은 일부러 두지 않았다)
#   status    상태
#   logs      최근 로그
#   check     배포 전 점검(시연 데이터·약한 설정·운영자 유무 등)
#   mail …    메일 발송 등록: register | status | off | test --to 주소 (등록·해제 뒤 up을 다시 실행)
#   admin …   운영자 계정 관리(scripts/create-admin.ts 인자)
set -euo pipefail
cd "$(dirname "$0")/.."
# 복구 연습처럼 두 번째 서버를 다룰 때만 바꾼다
ENV_FILE=${SINGIT_PILOT_ENV:-deploy/.env}
export SINGIT_PROJECT=${SINGIT_PROJECT:-singit-pilot}
compose() {
  local files=(-f deploy/compose.yml)
  if grep -qE '^SMTP_HOST=.+' "$ENV_FILE"; then files+=(-f deploy/compose.mail.yml); fi
  docker compose --env-file "$ENV_FILE" "${files[@]}" "$@"
}
rand() { node -p 'require("node:crypto").randomBytes(24).toString("base64url")'; }
need_env() {
  [ -f "$ENV_FILE" ] || { echo "[pilot] $ENV_FILE 파일이 없습니다. 먼저 bash scripts/pilot.sh init" >&2; exit 1; }
  # 앱 전용 DB 계정이 생기기 전에 만든 설정 파일이면 비밀번호를 채운다
  grep -qE '^SINGIT_APP_DB_PASSWORD=.+' "$ENV_FILE" || (umask 077; echo "SINGIT_APP_DB_PASSWORD=$(rand)" >>"$ENV_FILE")
}

case "${1:-}" in
  init)
    if [ -f "$ENV_FILE" ]; then echo "[pilot] $ENV_FILE 파일이 이미 있습니다(유지)."; exit 0; fi
    (umask 077; sed "s/^SINGIT_DB_PASSWORD=.*/SINGIT_DB_PASSWORD=$(rand)/; s/^SINGIT_APP_DB_PASSWORD=.*/SINGIT_APP_DB_PASSWORD=$(rand)/" deploy/.env.example >"$ENV_FILE")
    echo "[pilot] $ENV_FILE 생성(권한 600)"
    ;;
  build) need_env; compose build migrate app ;;
  up)
    need_env
    if ! grep -qE '^SINGIT_BIND=127\.0\.0\.1$' "$ENV_FILE" && ! grep -qE '^export const LEGAL_STATUS: .* = "final";$' src/content/legal.ts; then
      echo "[pilot] 약관·개인정보 안내가 아직 초안입니다. 법률 검토 뒤 src/content/legal.ts를 확정해야 바깥에 열 수 있습니다." >&2
      exit 2
    fi
    if ! grep -qE '^SINGIT_BIND=127\.0\.0\.1$' "$ENV_FILE" && [ "${SINGIT_PUBLIC_APPROVED:-}" != yes ]; then
      echo "[pilot] 바깥에 열리는 설정입니다. docs/DEPLOYMENT.md의 공개 전 조건과 승인을 마쳤다면 SINGIT_PUBLIC_APPROVED=yes 로 다시 실행하세요." >&2
      exit 2
    fi
    pending=.run/reapply-$SINGIT_PROJECT.txt
    if [ -f "$pending" ]; then
      # 백업에서 복구한 직후: 서비스를 열기 전에, 백업 뒤 탈퇴한 회원을 다시 처리한다. 실패하면 열지 않는다
      compose stop proxy app >/dev/null 2>&1 || true
      compose run --rm migrate >/dev/null
      compose run --rm -T --no-deps tools npx tsx scripts/reapply-withdrawals.ts <"$pending"
      mv "$pending" "$pending.done"
    fi
    compose up -d --wait proxy
    port=$(grep -E '^SINGIT_HTTPS_PORT=' "$ENV_FILE" | cut -d= -f2)
    echo "[pilot] 실행 중: https://$(grep -E '^SINGIT_SITE_ADDRESS=' "$ENV_FILE" | cut -d= -f2):${port:-8443}"
    ;;
  down) need_env; compose stop ;;
  status) need_env; compose ps -a ;;
  logs) need_env; compose logs --tail "${2:-100}" app proxy migrate ;;
  check) need_env; compose run --rm -T --no-deps tools npx tsx scripts/preflight.ts ;;
  mail)
    need_env; shift
    if [ "${1:-}" = test ] || [ "${1:-}" = alert ]; then compose run --rm -T --no-deps tools npx tsx scripts/mail.ts "$@"
    else npx tsx scripts/mail.ts "${1:-}" --file "$ENV_FILE" "${@:2}"; fi
    ;;
  admin) need_env; shift; compose run --rm --no-deps -e SINGIT_ADMIN_PASSWORD tools npx tsx scripts/create-admin.ts "$@" ;;
  *) echo "사용: bash scripts/pilot.sh init|build|up|down|status|logs [줄수]|check|mail register|admin create --email … --handle … --name …" >&2; exit 2 ;;
esac
