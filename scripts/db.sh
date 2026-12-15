#!/usr/bin/env bash
# SINGIT 데이터베이스 관리. 이 프로젝트 전용 컨테이너(singit-postgres)만 다룬다.
# 사용:
#   bash scripts/db.sh up         컨테이너 시작(없으면 생성) + 준비될 때까지 대기 + 검사용 DB(singit_test) 확인
#   bash scripts/db.sh down       컨테이너 정지(데이터 볼륨은 유지)
#   bash scripts/db.sh status     상태
#   bash scripts/db.sh migrate    마이그레이션 적용(prisma migrate deploy, .env의 DATABASE_URL)
#   bash scripts/db.sh migrate-test  검사용 DB에 마이그레이션 적용(환경변수 또는 .env의 TEST_DATABASE_URL, 없으면 생성)
#   bash scripts/db.sh seed-demo  시연 데이터 넣기(isDemo로 표시, 이미 있으면 건너뜀)
# 데이터 볼륨을 지우는 명령은 일부러 두지 않았다(데이터 삭제는 사용자 승인 사항).
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "[db] .env가 없습니다. 먼저 bash scripts/setup.sh 를 실행하세요." >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "[db] docker가 필요합니다." >&2; exit 1; }

CONTAINER=singit-postgres

wait_ready() {
  for _ in $(seq 1 60); do
    if docker exec "$CONTAINER" pg_isready -U singit -d singit >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "[db] 60초 안에 DB가 준비되지 않았습니다. docker logs $CONTAINER 를 확인하세요." >&2
  return 1
}

ensure_test_db() {
  if ! docker exec "$CONTAINER" psql -U singit -d singit -tAc "SELECT 1 FROM pg_database WHERE datname='singit_test'" | grep -q 1; then
    docker exec "$CONTAINER" createdb -U singit singit_test
    echo "[db] 검사용 DB singit_test 생성"
  fi
}

case "${1:-status}" in
  up)
    docker compose up -d db >/dev/null
    wait_ready
    ensure_test_db
    echo "[db] 실행 중: 127.0.0.1:$(grep -E '^SINGIT_DB_PORT=' .env | cut -d= -f2 || echo 55432) (컨테이너 $CONTAINER)"
    ;;
  down)
    docker compose stop db
    ;;
  status)
    docker ps -a --filter "name=^/${CONTAINER}$" --format '{{.Names}} {{.Status}} {{.Ports}}'
    ;;
  migrate)
    npx prisma migrate deploy
    ;;
  migrate-test)
    # 환경변수 TEST_DATABASE_URL이 있으면 그것을(별도 검사 DB), 없으면 .env 값을 쓴다
    url=${TEST_DATABASE_URL:-$(grep -E '^TEST_DATABASE_URL=' .env | cut -d= -f2-)}
    [ -n "$url" ] || { echo "[db] .env에 TEST_DATABASE_URL이 없습니다." >&2; exit 1; }
    name=${url##*/}; name=${name%%\?*}
    [[ "$name" =~ ^singit(_[a-z0-9]+)*_test$ ]] || { echo "[db] 검사용 DB 이름은 singit_…_test 형식이어야 합니다." >&2; exit 1; }
    if ! docker exec "$CONTAINER" psql -U singit -d singit -tAc "SELECT 1 FROM pg_database WHERE datname='$name'" | grep -q 1; then
      docker exec "$CONTAINER" createdb -U singit "$name"
      echo "[db] 검사용 DB $name 생성"
    fi
    DATABASE_URL="$url" npx prisma migrate deploy
    ;;
  seed-demo)
    npx tsx --env-file-if-exists=.env scripts/seed-demo.ts
    ;;
  *)
    echo "사용: bash scripts/db.sh up|down|status|migrate|migrate-test|seed-demo" >&2; exit 2
    ;;
esac
