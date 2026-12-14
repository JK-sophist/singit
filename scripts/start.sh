#!/usr/bin/env bash
# SINGIT 시작: DB 시작·마이그레이션 → 프로덕션 빌드 → 실행. PID/로그는 .run/에 기록.
# 사용: bash scripts/start.sh [포트]   (기본 3000, 환경변수 PORT도 가능)
# 환경변수:
#   HOST            바인딩 주소. 기본 0.0.0.0(사용자 결정, D-13: 같은 네트워크 기기에서 확인). 루프백만: HOST=127.0.0.1
#   SINGIT_INSTANCE 서버 이름(PID·로그 파일 이름). 기본 singit. 검수용은 scripts/review.sh가 review로 지정
#   SINGIT_DIST_DIR 빌드 디렉터리. 기본 .next. 실행 중인 다른 서버의 빌드 디렉터리를 쓰지 말 것
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd -P)
PORT=${1:-${PORT:-3000}}
HOST=${HOST:-0.0.0.0}
INSTANCE=${SINGIT_INSTANCE:-singit}
export SINGIT_DIST_DIR=${SINGIT_DIST_DIR:-.next}
DIST=$SINGIT_DIST_DIR
RUN=.run
PID_FILE=$RUN/$INSTANCE.pid
LOG=$RUN/$INSTANCE.log
mkdir -p "$RUN"

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1024 || PORT > 65535 )); then
  echo "[start] 포트 값이 올바르지 않습니다: $PORT" >&2; exit 2
fi
[[ "$INSTANCE" =~ ^[a-z0-9-]+$ ]] || { echo "[start] SINGIT_INSTANCE 값이 올바르지 않습니다: $INSTANCE" >&2; exit 2; }
[[ "$DIST" =~ ^\.next(-[a-z0-9]+)?$ ]] || { echo "[start] SINGIT_DIST_DIR은 .next 또는 .next-이름 형식이어야 합니다: $DIST" >&2; exit 2; }
[[ "$HOST" =~ ^[0-9.:a-fA-F]+$|^localhost$ ]] || { echo "[start] HOST 값이 올바르지 않습니다: $HOST" >&2; exit 2; }

# 소스가 빌드보다 새로운가
source_newer_than_build() {
  [ ! -f "$DIST/BUILD_ID" ] || [ -n "$(find src public prisma package.json next.config.ts -newer "$DIST/BUILD_ID" -print -quit 2>/dev/null)" ]
}

# 이미 이 프로젝트가 띄운 서버가 있으면 재사용
if [ -f "$PID_FILE" ]; then
  old=$(cat "$PID_FILE")
  if [[ "$old" =~ ^[0-9]+$ ]] && kill -0 "$old" 2>/dev/null && [ "$(readlink "/proc/$old/cwd" 2>/dev/null)" = "$ROOT" ]; then
    echo "[start] 이미 실행 중입니다 (PID $old). 다시 빌드하지 않습니다."
    # 실행 중인 서버가 최신 빌드를 제공한다고 가정하지 않는다(재검수 R01): 오래된 빌드면 분명히 알린다
    started=$(stat -c %Y "/proc/$old" 2>/dev/null || echo 0)
    built=$(stat -c %Y "$DIST/BUILD_ID" 2>/dev/null || echo 0)
    if source_newer_than_build || (( built > started )); then
      echo "[start] ⚠️ 이 서버는 현재 소스보다 오래된 빌드를 제공하고 있습니다. 반영하려면: SINGIT_INSTANCE=$INSTANCE bash scripts/stop.sh 후 다시 start.sh" >&2
      exit 3
    fi
    echo "[start] 실행 중 빌드는 최신입니다 (BUILD_ID $(cat "$DIST/BUILD_ID" 2>/dev/null))."
    exit 0
  fi
  rm -f "$PID_FILE"
fi

port_in_use() {
  if command -v ss >/dev/null 2>&1; then
    ss -ltnH "sport = :$1" 2>/dev/null | grep -q .
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
  fi
}
if port_in_use "$PORT"; then
  echo "[start] 포트 $PORT 를 다른 프로세스가 사용 중입니다. 다른 포트로 실행하세요: bash scripts/start.sh 3001" >&2
  exit 1
fi

[ -d node_modules ] || { echo "[start] 의존성이 없습니다. 먼저 bash scripts/setup.sh 를 실행하세요." >&2; exit 1; }
[ -f .env ] || { echo "[start] .env가 없습니다. 먼저 bash scripts/setup.sh 를 실행하세요." >&2; exit 1; }

# DB를 띄우고 아직 적용하지 않은 마이그레이션만 적용한다(데이터를 지우지 않음)
echo "[start] DB 확인 중…"
bash scripts/db.sh up >/dev/null || { echo "[start] DB를 시작하지 못했습니다. bash scripts/db.sh up 결과를 확인하세요." >&2; exit 1; }
[ -d src/generated/prisma ] || npx prisma generate >/dev/null
bash scripts/db.sh migrate >>"$LOG" 2>&1 || { echo "[start] 마이그레이션 실패. $LOG 를 확인하세요." >&2; tail -20 "$LOG" >&2; exit 1; }

# 소스가 빌드보다 새로우면 다시 빌드
if source_newer_than_build; then
  echo "[start] 프로덕션 빌드 중… ($DIST, 로그: $LOG)"
  if ! npm run build >"$LOG" 2>&1; then
    echo "[start] 빌드 실패. $LOG 를 확인하세요." >&2
    tail -20 "$LOG" >&2
    exit 1
  fi
fi

echo "[start] 서버 시작 ($HOST:$PORT, 빌드 $DIST, BUILD_ID $(cat "$DIST/BUILD_ID"))"
# setsid로 새 프로세스 그룹을 만들어 stop.sh가 이 그룹만 종료하게 한다
setsid npx next start -p "$PORT" -H "$HOST" >>"$LOG" 2>&1 < /dev/null &
pid=$!
echo "$pid" >"$PID_FILE"

for _ in $(seq 1 60); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "[start] 서버가 시작 중에 종료되었습니다. $LOG 를 확인하세요." >&2
    rm -f "$PID_FILE"; tail -20 "$LOG" >&2; exit 1
  fi
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null; then
    echo "[start] 실행 중: http://127.0.0.1:$PORT  (바인딩 $HOST, PID $pid, BUILD_ID $(cat "$DIST/BUILD_ID"), 로그 $LOG)"
    exit 0
  fi
  sleep 1
done
echo "[start] 60초 안에 응답이 없습니다. 서버를 중지합니다." >&2
kill -TERM -- "-$pid" 2>/dev/null || true
rm -f "$PID_FILE"
exit 1
