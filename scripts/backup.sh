#!/usr/bin/env bash
# DB + 업로드 음원 백업·복구 확인.
#   create dev|pilot          var/backups/<대상>-<UTC시각>/ 에 db.dump, uploads.tar, SHA256SUMS를 만든다
#   verify <백업 폴더>        파일이 손상되지 않았는지 확인
#   restore-test <백업 폴더>  같은 DB 서버에 임시 DB로 복구해 행 수와 모든 음원의 SHA-256을 대조한 뒤 임시 DB만 지운다
#   restore pilot <백업 폴더> 비어 있는 실증 서버에만 복구한다(데이터가 있으면 거부)
# 백업에는 이메일·비밀번호 해시·비공개 음원이 들어 있다: 폴더 권한 700. 오래된 백업은 자동으로 지우지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
# 복구 연습처럼 두 번째 서버를 다룰 때만 바꾼다
ENV_FILE=${SINGIT_PILOT_ENV:-deploy/.env}
export SINGIT_PROJECT=${SINGIT_PROJECT:-singit-pilot}
PROJECT=$SINGIT_PROJECT
umask 077
die() { echo "[backup] $*" >&2; exit 1; }
pilot() { docker compose --env-file "$ENV_FILE" -f deploy/compose.yml "$@"; }

# 대상별 접근 방법: DBX(DB 컨테이너에서 실행), 업로드를 tar로 내보내기
target() {
  case "$1" in
    dev) DBC=singit-postgres ;;
    pilot) [ -f "$ENV_FILE" ] || die "deploy/.env가 없습니다."; DBC=$(pilot ps -q db); [ -n "$DBC" ] || die "실증 DB가 실행 중이 아닙니다." ;;
    *) die "대상은 dev 또는 pilot" ;;
  esac
}
uploads_tar() {
  if [ "$1" = dev ]; then
    local d; d=$(grep -E '^STORAGE_LOCAL_DIR=' .env | cut -d= -f2-)
    tar -C "${d:-./var/uploads}" -cf - .
  else
    docker run --rm --network none -v ${PROJECT}_uploads:/u:ro postgres:17-alpine tar -C /u -cf - .
  fi
}
counts() { # 컨테이너 DB이름
  docker exec "$1" psql -U singit -d "$2" -tAc "SELECT 'users='||(SELECT count(*) FROM \"User\")||' songs='||(SELECT count(*) FROM \"Song\")||' covers='||(SELECT count(*) FROM \"Cover\")||' challenges='||(SELECT count(*) FROM \"Challenge\")||' reports='||(SELECT count(*) FROM \"Report\")||' media='||(SELECT count(*) FROM \"MediaFile\")||' audit='||(SELECT count(*) FROM \"AuditLog\")"
}
verify() { [ -f "$1/SHA256SUMS" ] || die "백업 폴더가 아닙니다: $1"; (cd "$1" && sha256sum -c --quiet SHA256SUMS) || die "백업 파일이 손상되었습니다."; }

case "${1:-}" in
  create)
    target "${2:-}"
    out=var/backups/$2-$(date -u +%Y%m%dT%H%M%SZ)
    mkdir -p "$out"
    # DB를 먼저 뜬다: 음원은 DB 행보다 먼저 저장되므로, 그 뒤에 뜬 파일 묶음에는 DB가 가리키는 음원이 모두 있다
    docker exec "$DBC" pg_dump -U singit -d singit -Fc --no-owner >"$out/db.dump"
    uploads_tar "$2" >"$out/uploads.tar"
    echo "$2" >"$out/TARGET"
    (cd "$out" && sha256sum db.dump uploads.tar TARGET >SHA256SUMS)
    echo "[backup] 완료: $out ($(du -sh "$out" | cut -f1))"
    ;;
  verify) verify "${2:-}"; echo "[backup] 손상 없음: $2" ;;
  restore-test)
    b=${2:-}; verify "$b"; target "$(cat "$b/TARGET")"
    tmpdb=singit_restorecheck_$(date +%s)
    tmpd=$(mktemp -d)
    trap 'docker exec "$DBC" dropdb -U singit --if-exists "$tmpdb" >/dev/null; rm -rf "$tmpd"' EXIT
    docker exec "$DBC" createdb -U singit "$tmpdb"
    docker exec -i "$DBC" pg_restore -U singit -d "$tmpdb" --no-owner --exit-on-error <"$b/db.dump"
    tar -C "$tmpd" -xf "$b/uploads.tar"
    echo "[backup] 복구한 DB: $(counts "$DBC" "$tmpdb")"
    docker exec "$DBC" psql -U singit -d "$tmpdb" -tAF '  ' -c 'SELECT "sha256", "storageKey" FROM "MediaFile"' >"$tmpd/media.sha256"
    n=$(grep -c . "$tmpd/media.sha256" || true)
    if [ "$n" -gt 0 ]; then (cd "$tmpd" && sha256sum -c --quiet media.sha256) || die "DB의 해시와 다른 음원이 있습니다."; fi
    echo "[backup] 복구 확인 통과: 음원 $n개의 SHA-256이 DB 기록과 같음"
    ;;
  restore)
    [ "${2:-}" = pilot ] || die "복구 대상은 pilot만 지원합니다."
    b=${3:-}; verify "$b"; target pilot
    pilot create app >/dev/null 2>&1 # 업로드 볼륨을 앱과 같은 소유자로 만든다(실행하지는 않음)
    tables=$(docker exec "$DBC" psql -U singit -d singit -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
    files=$(docker run --rm --network none -v ${PROJECT}_uploads:/u:ro postgres:17-alpine sh -c 'find /u -type f | head -1 | wc -l')
    [ "$tables" = 0 ] && [ "$files" = 0 ] || die "대상이 비어 있지 않아 멈췄습니다(테이블 $tables개). 빈 서버에서 DB만 띄운 뒤 복구하세요(docs/DEPLOYMENT.md)."
    docker exec -i "$DBC" pg_restore -U singit -d singit --no-owner --exit-on-error <"$b/db.dump"
    docker run --rm -i --network none -v ${PROJECT}_uploads:/u postgres:17-alpine sh -c 'tar -C /u -xf - && chown -R 1000:1000 /u' <"$b/uploads.tar"
    echo "[backup] 복구 완료: $(counts "$DBC" singit)"
    ;;
  *) echo "사용: bash scripts/backup.sh create dev|pilot | verify <폴더> | restore-test <폴더> | restore pilot <폴더>" >&2; exit 2 ;;
esac
