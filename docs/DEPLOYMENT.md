# DEPLOYMENT — 실증 배포 준비 (Phase 3)

> **아직 인터넷에 공개하지 않았다.** 이 문서의 구성은 이 컴퓨터 안(`127.0.0.1`)에서만 리허설했다. 공개는 아래 ‘공개 전 조건’을 마치고 사용자가 승인한 뒤에만 한다.

## 구성
한 대의 서버에서 Docker Compose(`deploy/compose.yml`)로 실행한다. 개발 서버(`start.sh`)·개발 DB와 이름·포트·볼륨이 다르다.

| 구성 | 역할 | 바깥 노출 |
|---|---|---|
| `proxy` (Caddy 2) | HTTPS, HTTP→HTTPS 이동, 신뢰 프록시(X-Forwarded-For를 실제 접속 주소로 다시 씀) | 80·443(기본 `127.0.0.1:8080·8443`) |
| `app` | SINGIT. 일반 사용자 권한, 모든 커널 권한 제거, 시연 모드 꺼짐 | 없음 |
| `db` (PostgreSQL 17) | 데이터 | 없음 |
| `migrate` | 시작할 때 새 마이그레이션만 적용하고 끝남 | 없음 |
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

## 백업과 복구
```bash
bash scripts/backup.sh create pilot            # var/backups/pilot-<UTC>/ : DB + 음원 + SHA-256 (권한 700)
bash scripts/backup.sh restore-test <폴더>     # 임시 DB로 복구해 행 수와 모든 음원의 해시를 대조(원본은 건드리지 않음)
```
새 서버로 복구: `pilot.sh init`·`build` → `docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait db` → `bash scripts/backup.sh restore pilot <폴더>` → `pilot.sh up`. 대상에 데이터가 있으면 복구를 거부한다.

- 백업 예약은 하지 않았다. 서버에서 예: `15 4 * * * cd <설치 경로> && bash scripts/backup.sh create pilot >> .run/backup.log 2>&1`
- 백업은 같은 서버에만 쌓이고 암호화·자동 삭제가 없다. 다른 장소로 옮기는 방법과 보관 기간을 정해야 한다(개인정보 포함).
- 개발 DB도 `create dev`로 백업할 수 있다.

## 감시
`GET /api/health`는 DB나 업로드 저장소가 안 되면 **503**이다. 컨테이너 상태 확인이 이 값을 쓴다. 외부 알림은 없다. 로그는 컨테이너별 10MB × 5개로 순환하며, 프록시 접속 기록에는 IP 주소가 들어 있다.

## 새 버전 올리기
백업 → `pilot.sh build` → `pilot.sh up`. 몇 초간 접속이 끊긴다. 마이그레이션은 되돌리지 않으므로 문제가 생기면 새 서버에 백업을 복구한다.

## 공개 전 조건 (모두 사용자 결정·외부 검토)
1. **공개 승인**: 서버, 도메인, 비용. 승인 전에는 `pilot.sh up`이 바깥에 여는 설정을 거부한다(`SINGIT_PUBLIC_APPROVED=yes` 필요).
2. **법률 검토**: `docs/legal/`의 약관·개인정보처리방침은 초안이다. 확정되면 가입 화면 동의와 고지 화면을 만들어야 한다(**아직 없음**).
3. **회원 탈퇴·개인정보 삭제**: 기능이 없다. 등록 곡·커버·감사 로그를 어떻게 할지 정책부터 정해야 한다.
4. **비밀번호 재설정·이메일 인증**: 메일 발송 서비스가 필요하다(비용·개인정보 위탁). 그전에는 비밀번호를 잊은 회원을 운영자가 도울 방법이 없다.
5. 저작권 신고(복제·전송 중단 요청) 창구와 담당자, AI 음악 도구별 약관 정리, 예비창업 지원자격 확인.
6. 백업 보관 장소·기간, 장애 연락 방법.
7. 실제 iPhone·Android 기기와 스크린리더 확인.
8. HTTPS 확인 뒤 `SINGIT_HSTS_SECONDS`를 `86400`부터 올린다. localhost에서는 0으로 둔다(브라우저가 다른 localhost 주소까지 막는다).

유료 증명·외부 신뢰 타임스탬프·보상 중개는 이 배포에 없다.
