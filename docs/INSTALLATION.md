# INSTALLATION — 설치와 실행

## 요구 사항
- Ubuntu 22.04+ (검증: 24.04)
- Node.js **22.12 이상 LTS** (검증: 26.15.0), npm 10+
- FFmpeg: 테스트 톤을 다시 만들 때만 (`sudo apt install ffmpeg`)
- DB·클라우드·API 키: **Phase 1에서는 필요 없음**

## 설치
```bash
bash scripts/setup.sh
```
- Node 버전 확인 → `npm ci`(lockfile 기준, 이미 최신이면 건너뜀) → Playwright Chromium 설치 → 테스트 톤 없으면 생성.
- 반복 실행해도 안전하다.
- Chromium 실행에 OS 라이브러리가 부족하면(다른 PC) 관리자 권한으로: `sudo npx playwright install-deps chromium`
  - 이 환경에서는 추가 라이브러리 없이 동작해 실행하지 않았다.

## 실행 / 중지
```bash
bash scripts/start.sh          # 0.0.0.0:3000 (이 기기: http://127.0.0.1:3000)
bash scripts/start.sh 3002     # 다른 포트
bash scripts/stop.sh
```
- 소스가 바뀌었으면 자동으로 프로덕션 빌드 후 `next start`.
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
`.env.example` 참고. Phase 1은 설정할 값이 없다. 실제 `.env*` 파일은 커밋하지 않는다(`.gitignore`).

## 시연 데이터 초기화
브라우저 MY → “시연 데이터 초기화”, 또는 개발자 도구에서 localStorage `singit-demo-v3` 삭제.

## 검수 수정 증거 다시 만들기
```bash
bash scripts/review.sh
node scripts/capture-audit-fixes.mjs http://127.0.0.1:3001 docs/audit/reaudit-fix/screenshots
```
