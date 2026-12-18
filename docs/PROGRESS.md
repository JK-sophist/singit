# PROGRESS — 진행 현황

현재: **Phase 4(공개 전 남은 항목 중 로컬에서 할 수 있는 것) 완료 → 사용자 확인 대기** (2026-12-17, 브랜치 `phase4`). 인터넷 공개·결제·외부 타임스탬프는 승인 전 금지. 결과와 남은 일 `docs/audit/PHASE4_REPORT.md`, 앞 단계 `docs/audit/PHASE3_REPORT.md`.
사용자가 3002번 서버(`SINGIT_INSTANCE=mine`, 개발 DB, 같은 와이파이·Tailscale)에서 직접 테스트 중이다. 다음 할 일은 테스트에서 나온 기능 추가·수정. 코드를 고쳐도 3002번은 다시 켜야 반영된다(`docs/INSTALLATION.md`, D-52).
2026-12-18: MR 필수·권리 확인 후 영구 고정(D-53) 반영, 커밋 전. 개발 DB는 백업 후 시연 곡 MR 보완과 마이그레이션 `20261218010000_mr_lock`을 적용했다. 다음은 SINGIT STUDIO(별도 지시문 대기, 싱크는 사용자 조절).
검수 수정 결과: `docs/audit/CLAUDE_PHASE2_FIX_REPORT.md`.
`bash scripts/test.sh` 종료코드 0, 183 passed(unit 61 · api 22 · mobile-390 69 · pc-1440 31). 재시작 영속성 수동 확인(`docs/TEST_REPORT.md`).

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

## Phase 2 — 실제 DB·API ✅ (2026-12-14~15, 브랜치 `phase2`)
- [x] 2-1 백엔드 기반: PostgreSQL 17 + Prisma 7, 환경변수 검증, 공통 API 래퍼(응답 형식·오류·요청 ID·로그 마스킹), 회원가입·로그인·세션, RBAC(회원·운영자), 요청 제한
- [x] 2-2 음원: 업로드·저장(로컬), 곡 번호 자동, 메타데이터·가사·MR, FFmpeg(ffprobe) 검증, 전역 플레이어 실제 재생(`/api/media`, Range), 서버 검색·장르, 개인 예약 큐(서버 저장)
- [x] 2-3 커버·창작자: 커버 모집·첫 커버 대기, SNS 링크 검증·중복, 참여 이력, 창작자·가창자 프로필
- [x] 2-4 챌린지: 생성·수정(작성 중/모집 중 허용 필드), 보상 제안 문장, 기간·상태 전이, 참여, 선정, 마감(서버 시각 자동), 당사자 자율 확인 표시만(금액·지급 없음)
- [x] 2-5 권리·신뢰: 권리 진술, SHA-256·서버 등록시각, 동일 해시 시스템 신고, 커버 조건, TEST 증명 신청(결제·외부 타임스탬프 없음), 신고, 게시중단·소명·복구, 처리 이력
- [x] 2-6 운영자: 통계, 신고·권리 대기열, 곡·커버·챌린지·회원(정지·권한) 관리, 게시물 숨김, 감사 로그(append-only, DB 트리거)
- [x] 보안 요구사항 13개 반영과 검증 위치: `docs/SECURITY.md`
- [x] 문서: `docs/API.md`, `docs/DATABASE.md` 신규, INSTALLATION·SECURITY·RIGHTS_POLICY·DECISIONS(D-26~37)·TEST_REPORT 갱신
- [x] 검수 후속(A01·A02·A04·A05·A08·A10·A11·A13·R01·R02) 서버 이행 — 회귀 테스트를 서버 기준으로 재작성(`tests/e2e/audit-fixes.spec.ts`, `tests/api/security.spec.ts`)

### Phase 2 미구현·제외 (숨기지 않음)
- S3 호환 저장소: 로컬 저장소만(`STORAGE_DRIVER=local`). 어댑터 경계는 `src/server/storage.ts`
- 이메일 인증: 메일 발송 서비스 필요(비용·개인정보) — 승인 사항
- 유료 증명 결제·외부 신뢰 타임스탬프: 정책상 승인 전 금지(TEST 기록만)
- 음원 지문·바이러스 검사, 자동 백업, 로그 수집·보관 정책
- IP 요청 제한은 신뢰 프록시 없이는 X-Forwarded-For를 꾸밀 수 있음(계정·전체 제한으로 보완)
- 실행 중인 `0.0.0.0:3000`은 여전히 Phase 1 빌드(사용자 결정으로 교체하지 않음). Phase 2를 보려면 `stop.sh` 후 `start.sh`(사용자 결정)

## Phase 2 — 독립 검수 수정 ✅ (2026-12-15)
- [x] P2-01 게시물 제재 원인 합산(운영자 숨김·남은 게시중단/소명·검토 중 신고), 행 잠금으로 동시 처리 직렬화, 새 마이그레이션 `20261215010000_moderation_sources`
- [x] P2-02 커버 조건 동의 서버 강제·기록, 기존 커버는 legacy-unknown, 새 마이그레이션 `20261215010100_cover_consent`
- [x] P2-03 예약 저장 실패 표시·다시 시도·되돌리기, 한 번에 PUT 하나, 불러오기 실패·불러오는 중 처리
- [x] P2-04 탐색 조건을 DB에서 적용 후 페이지, 커서·더 보기, 번호 입력 서버 조회
- [x] P2-05 운영 처리 사유 계약(2자 이상) 화면·API 통일
- [x] P2-06 문서 정합(이 파일, PRODUCT_SPEC·USER_FLOW·STORYBOARD·API·DATABASE·DECISIONS·INSTALLATION)
- [x] Codex 수정 검증(`CODEX_PHASE2_FIX_VERIFICATION.md`) 대응: V-01 계정 전환 중 예약 저장 누락 수정(세션 세대·`ownerId` 409), V-02·V-03 문서 정정. `test.sh` 214 passed (`docs/audit/CLAUDE_PHASE2_VERIFICATION_FIX_REPORT.md`)
- [x] Codex 재검수(`CODEX_PHASE2_VERIFICATION_RECHECK.md`) RV-01 대응: A→B→A 전환에서 옛 저장이 최신 예약을 덮는 문제 수정. `test.sh` 222 passed (`docs/audit/CLAUDE_PHASE2_RECHECK_FIX_REPORT.md`)
- [x] 예약 저장은 서버가 마지막에 처리한 값이 남는다: 사용자 확정(2026-12-17, D-43)

## Phase 3 — 테스트·실증 배포 준비 ✅ (2026-12-17, 브랜치 `phase3`)
- [x] 보안: 전체 API 라우트 자동 점검, IP 제한 우회 확인, 만료 세션 정리
- [x] 접근성: axe 자동 검사(모든 화면·열린 창), 그라데이션 대비 계산
- [x] 회귀: Firefox·WebKit 추가
- [x] 통합: 등록→선정→게시중단→복구 흐름, 동시 요청
- [x] 실증 배포 준비: `deploy/`, `scripts/pilot.sh`·`backup.sh`, 리허설·복구 연습
- [x] 발견한 결함 수정: 낮은 화면 홈 가림, 동시 예약 저장 500, 입력한 영상 주소 유실, 응답 없는 저장 대기, 상태 확인 200
- [x] 회원 탈퇴(D-46), 메일 비밀번호 재설정(D-47) — 메일은 나중에 `pilot.sh mail register`로 등록(사용자 결정). 업체 선정·실제 발송 확인은 남음
- [ ] 공개 전 조건(사용자 결정·외부 검토): `docs/DEPLOYMENT.md`
- [ ] 실제 기기·스크린리더 확인

## 알려진 제한 (2026-12-15 갱신)
- ~~로그인·운영자·알림은 시연 동작, 데이터는 localStorage에만~~ → Phase 1 기준 기록. Phase 2부터 서버 인증·권한·알림·DB 저장. localStorage에는 비로그인 예약·선택 곡·필터만 남는다.
- 알림은 화면 안 알림만(이메일·푸시 발송 없음). 이메일 인증 없음. 비밀번호 재설정은 메일 설정이 있어야 동작.
- 동의 기록 도입 전 커버(시연 데이터 포함)는 동의 시각을 알 수 없다(legacy-unknown).
- 홈 선곡기 목록은 곡 번호 오름차순 첫 1,000곡(로그인 시 내 비공개 곡 포함). 번호가 큰 곡은 번호 입력·탐색으로 접근.
- 실행 중인 `0.0.0.0:3000`(Phase 1 빌드)·`127.0.0.1:3001`(Phase 1 재검수 빌드)은 Phase 2 코드를 제공하지 않는다. 확인은 `/api/health`의 `buildId`(3000·3001은 이 경로가 없을 수 있음).
- 파일 선택 버튼 문구는 브라우저 언어를 따른다(영문 캡처는 헤드리스 기본 로캘 때문).
- 실기기 iOS/Android 미검증(Firefox·WebKit 엔진은 Phase 3에서 확인).
