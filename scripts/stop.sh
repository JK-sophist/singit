#!/usr/bin/env bash
# SINGIT 중지: start.sh가 기록한 PID의 프로세스 그룹만 종료한다. 이름 패턴으로 다른 프로세스를 찾지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd -P)
INSTANCE=${SINGIT_INSTANCE:-singit}
[[ "$INSTANCE" =~ ^[a-z0-9-]+$ ]] || { echo "[stop] SINGIT_INSTANCE 값이 올바르지 않습니다: $INSTANCE" >&2; exit 2; }
PID_FILE=.run/$INSTANCE.pid

if [ ! -f "$PID_FILE" ]; then
  echo "[stop] 실행 중인 SINGIT 서버($INSTANCE) 기록이 없습니다."
  exit 0
fi
pid=$(cat "$PID_FILE")
if ! [[ "$pid" =~ ^[0-9]+$ ]]; then
  echo "[stop] PID 파일이 손상되었습니다. 삭제합니다." >&2
  rm -f "$PID_FILE"; exit 1
fi
if ! kill -0 "$pid" 2>/dev/null; then
  echo "[stop] PID $pid 는 이미 종료되었습니다."
  rm -f "$PID_FILE"; exit 0
fi
# PID 재사용 방지: 이 프로젝트 디렉터리에서 시작된 프로세스인지 확인
cwd=$(readlink "/proc/$pid/cwd" 2>/dev/null || true)
if [ "$cwd" != "$ROOT" ]; then
  echo "[stop] PID $pid 는 이 프로젝트의 프로세스가 아닙니다($cwd). 종료하지 않고 기록만 지웁니다." >&2
  rm -f "$PID_FILE"; exit 1
fi
pgid=$(ps -o pgid= -p "$pid" | tr -d ' ')
if [ "$pgid" != "$pid" ]; then
  echo "[stop] 예상한 프로세스 그룹이 아닙니다. PID $pid 하나만 종료합니다."
  kill -TERM "$pid"
else
  kill -TERM -- "-$pgid"
fi
for _ in $(seq 1 15); do
  kill -0 "$pid" 2>/dev/null || break
  sleep 1
done
if kill -0 "$pid" 2>/dev/null; then
  echo "[stop] 15초 안에 종료되지 않아 강제 종료합니다."
  if [ "$pgid" = "$pid" ]; then kill -KILL -- "-$pgid"; else kill -KILL "$pid"; fi
fi
rm -f "$PID_FILE"
echo "[stop] 중지했습니다 (PID $pid)."
