# PROGRESS — 진행 현황

현재: **Phase 2 구현 진행 중 (2026-12-14)** — 2-1~2-6 서버·화면 연결, 보안 요구사항 반영, 전체 테스트 183 passed(단위·API·E2E 390/1440).
남은 일: docs/API.md·DATABASE.md 작성, INSTALLATION·TEST_REPORT·DECISIONS 갱신, `.env.example` 보강, 스크립트 재시작 영속성 수동 검증, `scripts/test.sh` 전체 실행 확인.

## Phase 0 — 점검·스킬·문서 ✅
- [x] 저장소 점검: 커밋 없는 새 저장소. 기존 파일(README, specs, docs/reference, .claude/settings.json)은 삭제·수정하지 않음 (README에는 실행 안내만 덧붙임)
- [ ] ⚠️ `SINGIT_Claude_Starter_V1.0.zip`이 작업 중 사라짐. 이 세션의 명령으로 삭제한 기록은 없고 원인은 확인하지 못했다. zip 안의 3개 파일(README, specs/MASTER_V1.0.md, docs/reference/home-reference.webp)은 zip 목록과 크기가 같아 내용은 남아 있다. 원본 zip이 필요하면 다시 받아야 한다.
- [x] 환경: Node 26.15.0, npm 11.21.3, FFmpeg 6.1.1, Docker 29.1.3 / pnpm·psql 없음(Phase 1 불필요)
- [x] 외부 스킬 검토·설치 (`docs/SKILLS.md`) — Hook·외부 바이너리 제외
- [x] 프로젝트 스킬 4종, CLAUDE.md
- [x] 디자인 시스템(픽셀 샘플링 토큰, 대비 검증), 스토리보드, 사용자 흐름, MVP 범위, 권리·보안 정책, 결정 기록

## Phase 1 — 프론트엔드 프로토타입 ✅
- [x] 홈 선곡기 (모바일·태블릿·PC)
- [x] 탐색, 곡 상세, 커버 참여·URL 제출, 곡 등록, 챌린지 목록/상세/생성, MY, 프로필, 로그인(시연), 알림, 증명(TEST), 운영자(시연), 404
- [x] 글로벌 플레이어(재생 유지, 자동재생 금지, 로딩·오류·재시도), 번호 입력 모달, 예약 큐
- [x] fixture 데이터 + 직접 생성 테스트 톤, DEMO 표시
- [x] setup/start/stop/test 스크립트 실행 검증
- [x] lint·typecheck·build·Playwright 88개 통과 (최초. 검수 수정 후 146개, `docs/TEST_REPORT.md`)
- [x] 5개 폭 화면 캡처 60장 + 원본 비교 (`docs/design/screenshots/`)

## Phase 1 — 독립 검수 수정 ✅ (2026-12-14)
- [x] A01~A14 전부 수정. 결과·검증·증거: `docs/audit/CLAUDE_FIX_REPORT.md`, `docs/audit/fix-screenshots/`
- [x] 회귀 테스트 추가: `tests/e2e/audit-fixes.spec.ts`, 탐색 가독성 5폭, 단위 24개. `bash scripts/test.sh` 종료코드 0, 146 passed
- [x] 결정 기록 D-07 변경(A06), D-15~D-23 추가
- [ ] 실행 중인 :3000 서버는 수정 전 빌드다(검수 지시에 따라 재시작하지 않음). 수정본을 보려면 사용자가 재시작 여부를 정한다.

## Phase 1 — 독립 재검수 대응 ✅ (2026-12-14)
- [x] R02 수정: 챌린지 마감 비교를 숫자 시각으로, 마감 불변이면 저장값 유지. 단위 2 + 브라우저 1 회귀 테스트. `test.sh` 149 passed
- [x] R01 대응: 수정본 검수 서버 `bash scripts/review.sh` → `http://127.0.0.1:3001`(`.next-review`). 그 주소에서 회귀 149 passed, A01~A14·R02 재현·측정·캡처 (`docs/audit/CLAUDE_REAUDIT_FIX_REPORT.md`, `docs/audit/reaudit-fix/`)
- [x] `start.sh`: 오래된 빌드 실행 중이면 경고(종료코드 3), `HOST`·`SINGIT_INSTANCE`·`SINGIT_DIST_DIR` 지원
- [x] 사용자 결정(2026-12-14): **`0.0.0.0:3000`은 유지**(교체하지 않음, D-13). 3000번은 수정 전 빌드를 계속 제공하므로 수정본 검수 주소는 3001
- [ ] 검수 서버 3001은 실행 중으로 남겨 둠(재검수용). 끝나면 `bash scripts/review.sh stop`

## 승인 대기 ⏳ (사용자 결정 필요)
1. 홈 디자인 승인 (`compare-home-reference.png`, `home-*.png`)
2. 원본 대비 추가 요소: DEMO 표시, `곡 정보` 링크, 선택 행 표시 (D-14)
3. 곡 번호 레트로 서체(Galmuri) 유지 여부 (D-03)
4. PC 확장 레이아웃 (D-06)
5. “목소리 N = 유효 커버 수”, 신고 접수 시 제외 규칙 (D-11)
6. 곡 등록 직후 비공개(권리 확인 대기) 정책의 실증 운영 방식 (D-12)
7. Impeccable 네이티브 엔진 사용 여부 (외부 바이너리 실행 승인)
8. 검수 수정으로 바뀐 하단 플레이어 표시: 재생 후 ‘멈춤/선택곡 듣기’ 줄, ‘시연용 테스트 톤’ 줄, `MR` 배지 (D-07 변경, 재생 전 홈 화면은 픽셀 동일)
9. 챌린지 마감 규칙(고른 날짜의 한국시간 23:59, 지나면 참여 불가)과 SNS ‘영상 하나’ 형식 제한 (D-16, D-18)

## Phase 2 (승인 후, 아직 시작 안 함)
DB(PostgreSQL + ORM) · 인증 · 업로드(로컬 어댑터 → S3 호환) · 서버 측 파일/URL 재검증 · 커버 제출 API · 챌린지 상태/권한 서버 검증 · 운영자 RBAC·신고·감사 로그 · 무결성 기록 서버 계산 · demo/운영 데이터 분리

### Phase 2 필수 이행: 검수 후속 (CLAUDE_FIX_PROMPT 중 서버가 있어야 완성되는 부분)
Phase 1에서는 브라우저 규칙까지 만들었고, 아래는 Phase 2 시작 시 **반드시** 같은 규칙을 서버에 옮겨야 완료된다. 각 항목은 해당 회귀 테스트를 서버 API 기준으로도 추가해야 닫는다.
- [ ] (A01·A04) 커버 제출 API: `challengeId`의 존재·곡 일치·상태·마감을 **서버 시각**으로 재검증(`checkChallengeEntry` 규칙 재사용). 클라이언트 값 불신
- [ ] (A04) 마감 시각 도달 시 open→closed 자동 전이(스케줄러 또는 조회 시 계산), 지난 마감일 공개·수정 거부를 서버에서도
- [ ] (A02) 게시중단·비공개 곡을 서버 응답 전체에서 제외(목록·상세·재생 URL 발급 404/403), 게시중단 이의(소명) 절차와 복원 기준
- [ ] (A08) `/my/songs/[id]`와 권리 보완 API의 소유자 확인을 세션 기준 서버 검증으로(IDOR). 시연용 ‘시연 계정으로 계속’ 제거
- [ ] (A10) 등록시각을 서버 UTC로 기록(`integrity.clock: "server"` 추가), 화면 문구에서 ‘시연’ 표기 정리. 알림 생성·발송 범위 결정
- [ ] (A11) `validateSnsUrl` 규칙 서버 재검증. 서버는 그 URL로 요청하지 않음(SSRF). 표준 주소 기준 중복 판정
- [ ] (A13) 권리 처리·신고 처리 append-only 서버 감사 로그(처리자=인증된 운영자 ID, 삭제 API 없음), 운영자 RBAC
- [ ] (A05) 외부 링크 `rel="ugc"` 추가 검토, CSP 헤더
- [ ] (R02) DB·API에서 마감을 문자열이 아닌 시각 타입(`timestamptz` 등)으로 저장·비교, ‘변경 없음’ 판정은 표기와 무관하게. 동일 경계 회귀 테스트를 API 기준으로도 추가
- [ ] (R01) 배포·운영 서버의 빌드 ID를 확인할 수 있는 수단(상태 엔드포인트 등) — 검수 대상과 수정본 일치 확인용. 외부 공개는 별도 승인

## Phase 3 (별도 승인 후)
보안·접근성(axe)·회귀·통합 테스트, 실기기 검증, 실증 배포 준비. 유료 증명은 공급자·법률 검토 후 별도 승인. 보상 중개는 계속 제외.

## 알려진 제한
- 로그인·운영자·알림은 시연 동작(권한 검사·발송 없음). 데이터는 브라우저 localStorage에만 저장.
- 파일 선택 버튼 문구는 브라우저 언어를 따른다(영문 캡처는 헤드리스 기본 로캘 때문).
- 실기기 iOS/Android, Firefox/WebKit 미검증.
