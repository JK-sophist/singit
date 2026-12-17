#!/usr/bin/env bash
# DB + 업로드 음원 백업·복구 확인.
#   keygen                    암호화 열쇠 deploy/backup.key 만들기. 있으면 이후 실증 백업은 항상 암호화된다
#   create dev|pilot          var/backups/<대상>-<UTC시각>/ 에 DB, 업로드, SHA256SUMS를 만든다
#   verify <백업 폴더>        파일이 손상되지 않았는지 확인
#   restore-test <백업 폴더>  같은 DB 서버에 임시 DB로 복구해 행 수와 모든 음원의 SHA-256을 대조한 뒤 임시 DB만 지운다
#   nightly pilot             정기 실행용: 공간 확인 → create → restore-test → 외부 복사(SINGIT_BACKUP_COPY_DIR) → 성공 표시
#   withdrawals pilot         탈퇴한 회원 ID 목록만 갱신(자주 실행: 복구 뒤 탈퇴 재처리에 쓰임)
#   restore pilot <백업 폴더> 비어 있는 실증 서버에만 복구한다(데이터가 있으면 거부)
# 백업에는 이메일·비밀번호 해시·비공개 음원이 들어 있다: 폴더 권한 700. 오래된 백업은 자동으로 지우지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
# 복구 연습처럼 두 번째 서버를 다룰 때만 바꾼다
ENV_FILE=${SINGIT_PILOT_ENV:-deploy/.env}
KEY=${SINGIT_BACKUP_KEY:-deploy/backup.key}
export SINGIT_PROJECT=${SINGIT_PROJECT:-singit-pilot}
PROJECT=$SINGIT_PROJECT
LEDGER=var/backups/withdrawn-$PROJECT.txt
umask 077
CLEAN=()
cleanup() { local c; for c in "${CLEAN[@]}"; do eval "$c" >/dev/null 2>&1 || true; done; }
trap cleanup EXIT
die() { echo "[backup] $*" >&2; exit 1; }
pilot() { docker compose --env-file "$ENV_FILE" -f deploy/compose.yml "$@"; }

GPGH=
gpgx() { # 사용자의 ~/.gnupg를 건드리지 않게 임시 홈을 쓴다
  [ -s "$KEY" ] || die "백업 열쇠($KEY)가 없습니다."
  gpg --homedir "$GPGH" --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file "$KEY" "$@"
}
gpg_home() { [ -n "$GPGH" ] || { GPGH=$(mktemp -d); CLEAN+=("gpgconf --homedir '$GPGH' --kill all; rm -rf '$GPGH'"); }; }
seal() { if [ "$1" = yes ]; then gpgx --symmetric --cipher-algo AES256 -o "$2.gpg"; else cat >"$2"; fi; }
unseal() { if [ -f "$1.gpg" ]; then gpgx --decrypt "$1.gpg"; else cat "$1"; fi; }

# 대상별 접근 방법: DBC(DB 컨테이너), 업로드를 tar로 내보내기
target() {
  case "$1" in
    dev) DBC=singit-postgres ;;
    pilot) [ -f "$ENV_FILE" ] || die "$ENV_FILE 파일이 없습니다."; DBC=$(pilot ps -q db); [ -n "$DBC" ] || die "실증 DB가 실행 중이 아닙니다." ;;
    *) die "대상은 dev 또는 pilot" ;;
  esac
}
uploads_tar() {
  if [ "$1" = dev ]; then
    local d; d=$(grep -E '^STORAGE_LOCAL_DIR=' .env | cut -d= -f2-)
    tar -C "${d:-./var/uploads}" -cf - .
  else
    docker run --rm --network none -v "${PROJECT}_uploads:/u:ro" postgres:17-alpine tar -C /u -cf - .
  fi
}
counts() { # 컨테이너 DB이름
  docker exec "$1" psql -U singit -d "$2" -tAc "SELECT 'users='||(SELECT count(*) FROM \"User\")||' songs='||(SELECT count(*) FROM \"Song\")||' covers='||(SELECT count(*) FROM \"Cover\")||' challenges='||(SELECT count(*) FROM \"Challenge\")||' reports='||(SELECT count(*) FROM \"Report\")||' media='||(SELECT count(*) FROM \"MediaFile\")||' audit='||(SELECT count(*) FROM \"AuditLog\")"
}
verify() {
  [ -f "$1/SHA256SUMS" ] || die "백업 폴더가 아닙니다: $1"
  (cd "$1" && sha256sum -c --quiet SHA256SUMS) || die "백업 파일이 손상되었습니다."
}

# 목록에는 더하기만 한다: 옛 백업으로 되돌린 DB에서 만들어도 이미 적힌 탈퇴가 사라지지 않는다
update_ledger() {
  local ids; mkdir -p var/backups
  ids=$(docker exec "$DBC" psql -U singit -d singit -tAc "SELECT id FROM \"User\" WHERE status = 'WITHDRAWN'")
  { cat "$LEDGER" 2>/dev/null || true; echo "$ids"; } | { grep . || true; } | sort -u >"$LEDGER.tmp"
  mv "$LEDGER.tmp" "$LEDGER"
}

create() { # 대상 → OUT
  local enc=no part
  target "$1"
  if [ "$1" = pilot ] && [ -s "$KEY" ]; then enc=yes; gpg_home; fi
  OUT=var/backups/$1-$(date -u +%Y%m%dT%H%M%SZ)
  [ "$PROJECT" = singit-pilot ] || [ "$1" = dev ] || OUT=var/backups/$PROJECT-$(date -u +%Y%m%dT%H%M%SZ)
  part=$OUT.partial; mkdir -p "$part"
  # DB를 먼저 뜬다: 음원은 DB 행보다 먼저 저장되므로, 그 뒤에 뜬 파일 묶음에는 DB가 가리키는 음원이 모두 있다
  docker exec "$DBC" pg_dump -U singit -d singit -Fc --no-owner --no-acl | seal $enc "$part/db.dump"
  uploads_tar "$1" | seal $enc "$part/uploads.tar"
  echo "$1" >"$part/TARGET"
  (cd "$part" && sha256sum db.dump* uploads.tar* TARGET >SHA256SUMS)
  mv "$part" "$OUT" # 중간에 실패한 백업은 .partial로 남아 정상 백업과 섞이지 않는다
  if [ "$1" = pilot ]; then update_ledger; fi
  echo "[backup] 완료: $OUT ($(du -sh "$OUT" | cut -f1), 암호화 $enc)"
}

restore_test() {
  local b=$1 tmpdb tmpd n
  verify "$b"; target "$(cat "$b/TARGET")"; gpg_home
  tmpdb=singit_restorecheck_$(date +%s)
  tmpd=$(mktemp -d)
  CLEAN+=("docker exec '$DBC' dropdb -U singit --if-exists '$tmpdb'" "rm -rf '$tmpd'")
  docker exec "$DBC" createdb -U singit "$tmpdb"
  unseal "$b/db.dump" | docker exec -i "$DBC" pg_restore -U singit -d "$tmpdb" --no-owner --no-acl --exit-on-error
  mkdir "$tmpd/u"
  unseal "$b/uploads.tar" | tar -C "$tmpd/u" -xf -
  echo "[backup] 복구한 DB: $(counts "$DBC" "$tmpdb")"
  docker exec "$DBC" psql -U singit -d "$tmpdb" -tAF '  ' -c 'SELECT "sha256", "storageKey" FROM "MediaFile"' >"$tmpd/media.sha256"
  n=$(grep -c . "$tmpd/media.sha256" || true)
  if [ "$n" -gt 0 ]; then (cd "$tmpd/u" && sha256sum -c --quiet ../media.sha256) || die "DB의 해시와 다른 음원이 있습니다."; fi
  echo "[backup] 복구 확인 통과: 음원 $n개의 SHA-256이 DB 기록과 같음"
}

case "${1:-}" in
  keygen)
    [ ! -e "$KEY" ] || die "$KEY 가 이미 있습니다. 바꾸면 예전 백업을 열 수 없어 그대로 둡니다."
    openssl rand -base64 48 | tr -d '\n' >"$KEY"
    echo "[backup] $KEY 생성(권한 600). 이 파일을 잃으면 암호화된 백업을 복구할 수 없습니다. 이 서버가 아닌 안전한 곳에도 보관하세요."
    ;;
  create) create "${2:-}" ;;
  verify) verify "${2:-}"; echo "[backup] 손상 없음: $2" ;;
  restore-test) restore_test "${2:-}" ;;
  withdrawals)
    [ "${2:-}" = pilot ] || die "대상은 pilot"
    target pilot; update_ledger
    if [ -n "${SINGIT_BACKUP_COPY_DIR:-}" ]; then [ -d "$SINGIT_BACKUP_COPY_DIR" ] || die "복사할 폴더가 없습니다."; cp "$LEDGER" "$SINGIT_BACKUP_COPY_DIR/"; fi
    echo "[backup] 탈퇴 목록 $(grep -c . "$LEDGER" || true)명(회원 ID만)"
    ;;
  nightly)
    [ "${2:-}" = pilot ] || die "대상은 pilot"
    mkdir -p .run var/backups
    exec 9>".run/backup-$PROJECT.lock"; flock -n 9 || die "다른 백업이 실행 중입니다."
    copy=${SINGIT_BACKUP_COPY_DIR:-}
    if [ -n "$copy" ]; then
      [ -s "$KEY" ] || die "암호화하지 않은 백업은 바깥으로 복사하지 않습니다. 먼저 backup.sh keygen"
      [ -d "$copy" ] || die "복사할 폴더가 없습니다(외부 디스크 연결을 확인하세요)."
    fi
    # 업로드 크기의 3배(백업 + 복구 확인용 임시 파일)와 1GB 여유
    need=$(docker run --rm --network none -v "${PROJECT}_uploads:/u:ro" postgres:17-alpine du -sk /u | cut -f1)
    free=$(df -Pk var/backups | awk 'NR==2{print $4}')
    [ "$free" -gt $((need * 3 + 1048576)) ] || die "디스크 공간이 부족해 백업하지 않았습니다."
    create pilot
    restore_test "$OUT"
    if [ -n "$copy" ]; then
      name=$(basename "$OUT")
      cp -r "$OUT" "$copy/$name.partial"; verify "$copy/$name.partial"; mv "$copy/$name.partial" "$copy/$name"
      cp "$LEDGER" "$copy/"
      echo "[backup] 외부 복사 확인: $copy/$name"
    fi
    echo "$OUT" >"var/backups/LAST_OK-$PROJECT"
    ;;
  restore)
    [ "${2:-}" = pilot ] || die "복구 대상은 pilot만 지원합니다."
    b=${3:-}; verify "$b"; target pilot; gpg_home
    pilot create app >/dev/null 2>&1 # 업로드 볼륨을 앱과 같은 소유자로 만든다(실행하지는 않음)
    tables=$(docker exec "$DBC" psql -U singit -d singit -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
    files=$(docker run --rm --network none -v "${PROJECT}_uploads:/u:ro" postgres:17-alpine sh -c 'find /u -type f | head -1 | wc -l')
    [ "$tables" = 0 ] && [ "$files" = 0 ] || die "대상이 비어 있지 않아 멈췄습니다(테이블 $tables개). 빈 서버에서 DB만 띄운 뒤 복구하세요(docs/DEPLOYMENT.md)."
    # 탈퇴 목록: 직접 지정하거나, 백업 옆의 목록 중에서 찾는다
    ledger=${SINGIT_WITHDRAWN_LIST:-}
    if [ -z "$ledger" ]; then
      found=("$(dirname "$b")"/withdrawn-*.txt)
      [ ${#found[@]} -le 1 ] || die "탈퇴 목록이 여러 개입니다. SINGIT_WITHDRAWN_LIST=파일 로 하나를 고르세요: ${found[*]}"
      ledger=${found[0]}
    fi
    [ -f "$ledger" ] || [ "${SINGIT_NO_WITHDRAWN_LIST:-}" = yes ] || die "탈퇴 목록(withdrawn-*.txt)이 없습니다. 백업 뒤 탈퇴한 회원이 되살아날 수 있습니다. 그래도 복구하려면 SINGIT_NO_WITHDRAWN_LIST=yes"
    mkdir -p .run
    # 복구보다 먼저 남긴다: 중간에 실패해도 pilot.sh up이 재처리 없이 서비스를 열지 않는다
    if [ -f "$ledger" ]; then cp "$ledger" ".run/reapply-$PROJECT.txt"; fi
    unseal "$b/db.dump" | docker exec -i "$DBC" pg_restore -U singit -d singit --no-owner --no-acl --exit-on-error
    unseal "$b/uploads.tar" | docker run --rm -i --network none -v "${PROJECT}_uploads:/u" postgres:17-alpine sh -c 'tar -C /u -xf - && chown -R 1000:1000 /u'
    echo "[backup] 복구 완료: $(counts "$DBC" singit)"
    echo "[backup] 다음: bash scripts/pilot.sh up (서비스를 열기 전에 탈퇴 목록을 다시 처리합니다)"
    ;;
  *) echo "사용: bash scripts/backup.sh keygen | create dev|pilot | verify <폴더> | restore-test <폴더> | nightly pilot | withdrawals pilot | restore pilot <폴더>" >&2; exit 2 ;;
esac
