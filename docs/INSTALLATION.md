# INSTALLATION — 설치와 실행

## 요구 사항
- Ubuntu 22.04+ (검증: 24.04)
- Node.js **22.12 이상 LTS** (검증: 26.15.0), npm 10+
- **FFmpeg(ffprobe)**: 업로드 음원 검증에 필수 (`sudo apt install ffmpeg`)
- **Docker** (compose 플러그인): PostgreSQL 17 컨테이너 `singit-postgres`를 `127.0.0.1:55432`에 띄운다
- 클라우드·외부 API 키·유료 서비스: 필요 없음

## 설치
```bash
bash scripts/setup.sh
```
- Node 버전 확인 → `npm ci`(lockfile 기준, 이미 최신이면 건너뜀) → Playwright Chromium 설치 → 테스트 톤 없으면 생성
  → `.env`가 없으면 **무작위 DB 비밀번호·시연 비밀번호로 생성**(권한 600, 커밋 금지. 있으면 건드리지 않음)
  → DB 컨테이너 시작·검사용 DB 생성 → Prisma 클라이언트 생성·마이그레이션 → 시연 데이터(`SINGIT_DEMO_MODE=true`일 때, 이미 있으면 건너뜀).
- 반복 실행해도 안전하다. 데이터를 지우는 단계는 없다.
- 시연 계정: `haneulsu@demo.singit.local`(창작자), `haruum@…`, `dalmuri@…`, `demoadmin@…`(운영자). 비밀번호는 `.env`의 `SINGIT_DEMO_PASSWORD`.
- 실제 운영자 계정: `bash scripts/admin.sh create --email … --handle … --name …`(비밀번호는 콘솔에서 입력, 화면에 표시되지 않음, 12자 이상). 웹에는 운영자 생성 경로가 없다.

## 데이터베이스
```bash
bash scripts/db.sh up | down | status   # down은 컨테이너만 멈춤, 데이터 볼륨 유지
bash scripts/db.sh migrate              # 개발 DB 마이그레이션 (start.sh가 자동 실행)
bash scripts/db.sh migrate-test         # 검사용 DB (test.sh가 자동 실행)
bash scripts/db.sh seed-demo
```
구조는 `docs/DATABASE.md`, API는 `docs/API.md`. 업로드 파일은 `var/uploads/`(커밋 안 함).
- Chromium 실행에 OS 라이브러리가 부족하면(다른 PC) 관리자 권한으로: `sudo npx playwright install-deps chromium`
  - 이 환경에서는 추가 라이브러리 없이 동작해 실행하지 않았다.

## 실행 / 중지
```bash
bash scripts/start.sh          # 0.0.0.0:3000 (이 기기: http://127.0.0.1:3000)
bash scripts/start.sh 3002     # 다른 포트
bash scripts/stop.sh
```
- `.env` 필수. DB 컨테이너를 켜고 마이그레이션을 적용한 뒤, 소스(또는 `prisma/`)가 바뀌었으면 프로덕션 빌드 후 `next start`.
- 데이터는 DB 볼륨과 `var/uploads`에 남으므로 `stop.sh` → `start.sh` 후에도 그대로다.
- 상태 확인: `curl http://127.0.0.1:3000/api/health` → DB 연결과 제공 중인 BUILD_ID.
- 기본 `0.0.0.0`에 바인딩(같은 네트워크의 기기에서 접속 가능, D-13 사용자 결정). 이 기기에서만 열려면 `HOST=127.0.0.1 bash scripts/start.sh`.
- PID `.run/singit.pid`, 로그 `.run/singit.log`.
- 포트를 다른 프로세스가 쓰면 실패(종료코드 1). 이미 이 프로젝트 서버가 떠 있으면 재사용하되, **그 서버의 빌드가 현재 소스보다 오래되었으면 경고하고 종료코드 3**. 반영하려면 `stop.sh` 후 `start.sh`.

## 수정본 검수 서버 (실행 중인 3000번을 멈추지 않고)
```bash
bash scripts/review.sh         # .next-review에 빌드 → http://127.0.0.1:3001, BUILD_ID 출력
bash scripts/review.sh stop
E2E_BASE_URL=http://127.0.0.1:3001 npx playwright test   # 실행 중인 주소에 회귀 스위트
```
`start.sh`/`stop.sh`는 `SINGIT_INSTANCE`(PID·로그 이름), `SINGIT_DIST_DIR`(`.next` 또는 `.next-이름`), `HOST`를 받는다.
- `stop.sh`는 PID 파일의 프로세스 그룹만, 그 프로세스가 이 프로젝트 디렉터리에서 시작된 경우에만 종료한다.

## 검사
```bash
bash scripts/test.sh           # lint → typecheck → build → Playwright, 실패 시 0이 아닌 종료코드
npm run lint | npm run typecheck | npm run build | npx playwright test
```
E2E 서버는 3100 포트(`E2E_PORT`로 변경). `test.sh`는 `SINGIT_DIST_DIR=.next-test`로 빌드해 실행 중인 서버의 `.next`를 덮어쓰지 않는다. 결과 요약 `.run/test-summary.txt`, HTML 리포트 `playwright-report/`.
- 검사 서버는 **검사용 DB `singit_test`와 `var/uploads-test`**를 쓴다. 시작 시 이 DB를 비우고 시연 데이터를 다시 넣는다(개발 DB `singit`은 건드리지 않음).
- Playwright를 직접 돌릴 때는 먼저 `SINGIT_DIST_DIR=.next-test npm run build`.
- `E2E_BASE_URL`로 이미 떠 있는 서버를 검사하면 DB 초기화를 하지 않는다. 그 서버가 검사용 DB를 쓰지 않으면 DB를 직접 고치는 일부 테스트(마감 시각 조정)는 맞지 않는다.

## 개발 서버
```bash
npm run dev                    # 핫 리로드, http://localhost:3000
```

## 화면 캡처
```bash
bash scripts/start.sh
node scripts/capture-screens.mjs http://localhost:3000 docs/design/screenshots [경로...]
```

## 환경변수
`.env.example` 참고(설명 포함). `setup.sh`가 `.env`를 만든다. 실제 `.env*` 파일은 커밋하지 않는다(`.gitignore`, `.env.example`만 예외).

## 브라우저 캐시
화면 상태(재생·예약 캐시)는 localStorage `singit-v4`에 있고, 원본 데이터는 서버 DB다. 캐시를 지워도 데이터는 사라지지 않는다.

## 검수 수정 증거 다시 만들기
```bash
bash scripts/review.sh
node scripts/capture-audit-fixes.mjs http://127.0.0.1:3001 docs/audit/reaudit-fix/screenshots
```

## 다른 검사 DB로 검사하기 (2026-12-15)
`singit_test`·`var/uploads-test`에 보존할 데이터(예: 검수 증거)가 있으면 초기화하지 말고 다른 검사 DB를 쓴다. 이름은 `singit_…_test`, 저장소는 `var/uploads-…-test` 형식만 허용된다.
```bash
B=$(grep ^TEST_DATABASE_URL .env | cut -d= -f2-)
export TEST_DATABASE_URL="${B%/*}/singit_p2fix_test" TEST_STORAGE_DIR=./var/uploads-p2fix-test SINGIT_DIST_DIR=.next-test
bash scripts/db.sh migrate-test        # 없으면 만들고 마이그레이션
npm run build && npx playwright test   # 3100 포트, 이 DB를 시작 시 비우고 시연 데이터 시드
```
화면 증거 캡처: `npx playwright test -c playwright.capture.config.ts`(결과 `docs/audit/phase2-fix/screens/`, `events.json`).

## 지금 보는 서버의 빌드 확인
`curl -s http://127.0.0.1:<포트>/api/health` → `buildId`를 그 서버의 빌드 디렉터리 `BUILD_ID`(예: `.next-test/BUILD_ID`)와 비교한다. 응답 200만으로 최신 빌드라고 판단하지 않는다. `0.0.0.0:3000`(Phase 1 빌드)과 `127.0.0.1:3001`(Phase 1 재검수 빌드)은 사용자 결정으로 유지 중이며 Phase 2 코드가 아니다.

## 다른 브라우저 검사·실증 구성 (Phase 3)
- Firefox·WebKit: `bash scripts/test.sh` 뒤 `bash scripts/test-browsers.sh`. 관리자 권한은 필요 없다(부족한 라이브러리는 `.run/browser-libs`에만 푼다. Ubuntu 24.04에서 확인).
- 실증 컨테이너·백업: `docs/DEPLOYMENT.md`.

## 여러 사람이 함께 테스트하기 (같은 네트워크)
```bash
SINGIT_INSTANCE=mine SINGIT_DIST_DIR=.next-dev HOST=0.0.0.0 bash scripts/start.sh 3002   # 켜기
SINGIT_INSTANCE=mine bash scripts/stop.sh                                                 # 끄기
bash scripts/admin.sh promote --email 가입한주소                                           # 운영자로 올리기
bash scripts/backup.sh create dev                                                         # 백업
```
접속 주소는 `http://<이 컴퓨터의 IP>:3002`. 개발 DB를 쓰므로 올린 곡은 서버를 다시 켜도 남는다.
