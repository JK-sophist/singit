# DEPLOYMENT — 실증 배포 준비

> **아직 인터넷에 공개하지 않았다.** 이 문서의 구성은 이 컴퓨터 안(`127.0.0.1`)에서만 리허설했다. 공개는 아래 ‘공개 전 조건’을 마치고 사용자가 승인한 뒤에만 한다.

## 구성
한 대의 서버에서 Docker Compose(`deploy/compose.yml`)로 실행한다. 개발 서버(`start.sh`)·개발 DB와 이름·포트·볼륨이 다르다.

| 구성 | 역할 | 바깥 노출 |
|---|---|---|
| `proxy` (Caddy 2) | HTTPS, HTTP→HTTPS 이동, 신뢰 프록시(X-Forwarded-For를 실제 접속 주소로 다시 씀) | 80·443(기본 `127.0.0.1:8080·8443`) |
| `app` | SINGIT. 일반 사용자 권한, 모든 커널 권한 제거, 시연 모드 꺼짐 | 없음 |
| `db` (PostgreSQL 17) | 데이터 | 없음 |
| `migrate` | 시작할 때 새 마이그레이션을 적용하고, 앱 전용 DB 계정(`singit_app`)의 권한을 맞춘 뒤 끝남 | 없음 |
| `tools` | 운영자 생성, 배포 전 점검(명령 실행 때만) | 없음 |

## 리허설
```bash
bash scripts/pilot.sh init     # deploy/.env(무작위 DB 비밀번호, 권한 600, 커밋 안 됨)
bash scripts/pilot.sh build
bash scripts/pilot.sh up       # https://localhost:8443 (이 컴퓨터 전용, 자체 서명 인증서 경고는 정상)
bash scripts/pilot.sh admin create --email … --handle … --name …
bash scripts/pilot.sh check    # 시연 데이터·약한 설정·운영자 유무 점검. 실패가 있으면 종료코드 1
bash scripts/pilot.sh status | logs | down
```
자동 리허설은 `scripts/pilot-rehearsal.ts`(localhost 전용, 검사 계정을 만든다). 결과 기록: `docs/audit/phase3/rehearsal.log`.
리허설 볼륨(`singit-pilot_*`, `singit-drill_*`)에는 검사 계정이 남아 있다. 공개 서버는 새 서버·새 볼륨으로 시작한다.

## 메일 발송 등록 (나중에, 따로)
등록하지 않아도 서비스는 그대로 동작하고, 비밀번호 재설정 화면만 ‘준비 중’으로 나온다. 업체에서 SMTP 접속 정보를 받은 뒤:
```bash
bash scripts/pilot.sh mail register            # 값을 차례로 묻고 저장(비밀번호는 화면에 안 보임)
bash scripts/pilot.sh up                       # 적용
bash scripts/pilot.sh mail test --to 내주소     # 시험 메일 한 통
bash scripts/pilot.sh mail status | off        # 확인 | 해제(비밀번호 삭제, 다시 up)
```
개발 서버는 `bash scripts/mail.sh register|status|off|test`를 쓰고 서버를 다시 시작한다. 다시 빌드할 필요는 없다. 값이 잘못되면 저장하지 않는다. 실제 업체를 통한 발송과 스팸함 분류는 아직 확인하지 않았다.

## 백업과 복구
```bash
bash scripts/backup.sh keygen                  # 암호화 열쇠 deploy/backup.key(한 번만). 서버 밖에도 보관. 잃으면 복구 불가
bash scripts/backup.sh create pilot            # var/backups/pilot-<UTC>/ : DB + 음원 + SHA-256 (권한 700)
bash scripts/backup.sh restore-test <폴더>     # 임시 DB로 복구해 행 수와 모든 음원의 해시를 대조(원본은 건드리지 않음)
```
새 서버로 복구: `pilot.sh init`·`build` → `docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait db` → `bash scripts/backup.sh restore pilot <폴더>` → `pilot.sh up`. 암호화한 백업이면 `deploy/backup.key`를 먼저 옮겨 둔다. 대상에 데이터가 있으면 복구를 거부한다.

**탈퇴 재처리**: 옛 백업에는 그 뒤 탈퇴한 회원이 살아 있다. 그래서 탈퇴한 회원 ID 목록(`var/backups/withdrawn-*.txt`)을 따로 모으고, `restore`가 백업 옆의 목록을 읽어 `pilot.sh up`이 서비스를 열기 전에 다시 처리한다. 목록이 없으면 복구를 거부한다. 마지막으로 목록을 갱신한 뒤의 탈퇴는 되살아날 수 있다.

- 예약은 등록하지 않았다. 서버를 정한 뒤 crontab에 넣을 예:
  ```
  15 4 * * *   cd <설치 경로> && SINGIT_BACKUP_COPY_DIR=<외부 디스크 폴더> bash scripts/backup.sh nightly pilot >> .run/backup.log 2>&1
  */10 * * * * cd <설치 경로> && SINGIT_BACKUP_COPY_DIR=<외부 디스크 폴더> bash scripts/backup.sh withdrawals pilot >> .run/backup.log 2>&1
  */5 * * * *  cd <설치 경로> && bash scripts/monitor.sh >> .run/monitor.log 2>&1
  ```
- `nightly`는 복구 확인까지 통과해야 성공으로 기록한다. 외부 복사는 암호화한 백업만 한다.
- 자동 삭제는 없다. 외부 보관 장소와 보관 기간을 정해야 한다(개인정보 포함).
- 개발 DB도 `create dev`로 백업할 수 있다.

## 감시
`GET /api/health`는 DB나 업로드 저장소가 안 되면 **503**이다. 컨테이너 상태 확인이 이 값을 쓴다. `scripts/monitor.sh`가 서비스 응답, 디스크(85%), 확인된 백업(26시간)을 점검하고 이상이 있으면 종료코드 1이다. 메일을 등록하고 `deploy/.env`의 `SINGIT_ALERT_EMAIL`을 채우면 상태가 바뀔 때 메일을 보낸다. 같은 서버에서 돌기 때문에 서버가 꺼지면 알릴 수 없다: 공개 운영에는 바깥에서 보는 감시가 따로 필요하다. 로그는 컨테이너별 10MB × 5개로 순환하며, 프록시 접속 기록에는 IP 주소가 들어 있다.

## 새 버전 올리기
백업 → `pilot.sh build` → `pilot.sh up`. 몇 초간 접속이 끊긴다. 마이그레이션은 되돌리지 않으므로 문제가 생기면 새 서버에 백업을 복구한다.

## 공개 전 조건 (모두 사용자 결정·외부 검토)
1. **공개 승인**: 서버, 도메인, 비용. 승인 전에는 `pilot.sh up`이 바깥에 여는 설정을 거부한다(`SINGIT_PUBLIC_APPROVED=yes` 필요).
2. **법률 검토**: `docs/legal/`의 약관·개인정보처리방침은 초안이다. 가입 동의와 고지 화면은 있다(D-48). 확정되면 `src/content/legal.ts`의 문구·버전·상태를 바꾼다. 초안인 동안 `pilot.sh up`은 바깥에 여는 설정을 거부한다.
3. **회원 탈퇴**: 구현했다(D-46). 남기는 자료(곡 파일, 커버, 감사 로그 속 이름, 백업)의 보관 기간은 법률 검토에서 정한다. 정지된 회원의 탈퇴 요청을 받을 창구도 필요하다.
4. **메일 발송 서비스**: 재설정 기능은 구현했고 발송 업체가 정해지지 않았다(D-47). 업체 계약, 보내는 도메인의 SPF·DKIM·DMARC 설정, 개인정보 위탁 고지가 필요하다. 가입 때 이메일 확인은 없다.
5. 저작권 신고(복제·전송 중단 요청) 창구와 담당자, AI 음악 도구별 약관 정리, 예비창업 지원자격 확인.
6. 백업 열쇠의 별도 보관, 외부 보관 장소·기간, cron 등록, 장애 알림을 받을 주소와 바깥 감시.
7. 실제 iPhone·Android 기기와 스크린리더 확인.
8. HTTPS 확인 뒤 `SINGIT_HSTS_SECONDS`를 `86400`부터 올린다. localhost에서는 0으로 둔다(브라우저가 다른 localhost 주소까지 막는다).

유료 증명·외부 신뢰 타임스탬프·보상 중개는 이 배포에 없다.
