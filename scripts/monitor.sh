#!/usr/bin/env bash
# 실증 서버 점검 한 번. 이상이 있으면 종료코드 1. cron으로 5분마다 실행하도록 만들었다(docs/DEPLOYMENT.md).
# SINGIT_ALERT_EMAIL과 메일 등록이 있으면 상태가 바뀔 때만(이상 발생·회복) 메일을 보낸다.
# 이 서버 자체가 꺼지거나 메일이 막히면 알릴 수 없다: 공개 운영에는 바깥에서 보는 감시가 따로 필요하다.
set -uo pipefail
cd "$(dirname "$0")/.."
ENV_FILE=${SINGIT_PILOT_ENV:-deploy/.env}
export SINGIT_PROJECT=${SINGIT_PROJECT:-singit-pilot}
[ -f "$ENV_FILE" ] || { echo "[monitor] $ENV_FILE 파일이 없습니다." >&2; exit 2; }
val() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed "s/^'\(.*\)'$/\1/"; }
host=$(val SINGIT_SITE_ADDRESS); port=$(val SINGIT_HTTPS_PORT)
problems=()

# 앱·DB·저장소: 프록시를 거쳐 이 컴퓨터에서 확인. 리허설(localhost)만 자체 서명 인증서를 허용
opt=(); [ "${host:-localhost}" = localhost ] && opt=(-k)
code=$(curl -s "${opt[@]}" -o /dev/null -w '%{http_code}' --max-time 15 --resolve "${host:-localhost}:${port:-8443}:127.0.0.1" "https://${host:-localhost}:${port:-8443}/api/health")
[ "$code" = 200 ] || problems+=("서비스 응답 이상(상태 $code)")

used=$(df -P . | awk 'NR==2{sub("%","",$5); print $5}')
[ "$used" -lt "${SINGIT_DISK_LIMIT:-85}" ] || problems+=("디스크 사용량 ${used}%")

mark=var/backups/LAST_OK-$SINGIT_PROJECT
if [ ! -f "$mark" ]; then problems+=("확인된 백업 없음")
elif [ -z "$(find "$mark" -mmin -"$(( ${SINGIT_BACKUP_MAX_HOURS:-26} * 60 ))")" ]; then problems+=("마지막 확인된 백업이 ${SINGIT_BACKUP_MAX_HOURS:-26}시간보다 오래됨"); fi

mkdir -p .run
state=.run/monitor-$SINGIT_PROJECT.state
now=$(IFS=,; echo "${problems[*]}")
now=${now//,/, }
before=$(cat "$state" 2>/dev/null || true)
echo "[monitor] $(date -u +%FT%TZ) ${now:-정상}"
# 숫자만 달라진 같은 문제로 다시 알리지 않는다
if [ "$(tr -d 0-9 <<<"$now")" != "$(tr -d 0-9 <<<"$before")" ]; then
  to=$(val SINGIT_ALERT_EMAIL)
  if [ -n "$to" ] && [ -n "$(val SMTP_HOST)" ]; then
    # 보내지 못하면 상태를 저장하지 않아 다음 점검 때 다시 시도한다
    if bash scripts/pilot.sh mail alert --to "$to" --text "${now:-모든 항목이 정상으로 돌아왔습니다.}" >/dev/null 2>&1; then printf '%s' "$now" >"$state"; else echo "[monitor] 알림 메일을 보내지 못했습니다." >&2; fi
  else printf '%s' "$now" >"$state"; fi
fi
[ -z "$now" ]
