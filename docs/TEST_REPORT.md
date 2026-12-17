# TEST_REPORT — 검증 결과

## 여러 사람 테스트 서버 준비 (2026-12-17, D-52)
`bash scripts/test.sh` 종료코드 0, **266 passed**(빌드 `3cj8KMw03dJ6Xba9qE5rA`, DB `singit_lan_test`). 실제 네트워크 주소로 `flows.spec.ts` 실행: 11 passed, 1 failed. 실패는 파일을 고른 즉시 해시가 보이기를 기대하는 검사로, http 주소에서는 서버가 등록 뒤 보여 주는 것이 의도한 동작이다. 다른 실제 기기에서는 확인하지 않았고 Firefox·WebKit은 다시 돌리지 않았다.

## Phase 4 (2026-12-17)
빌드 `z8eAIaw8sUrfiAJnevFqO`. `bash scripts/test.sh` 종료코드 0.

| 프로젝트 | 수 | 추가된 것 |
|---|---|---|
| unit | 78 | 동시 요청 나눠 쓰기(`share-next.spec.ts`) |
| api | 55 | 가입 동의 조건·기록, 탈퇴 뒤 보존(`consent.spec.ts`) |
| mobile-390 | 98 | 가입 동의 흐름, 회원가입·약관 화면 접근성 |
| pc-1440 | 34 | |
| **합계** | **265** | 실패·건너뜀 0 |
| Firefox / WebKit | 98 / 98 | 전체 회귀, 같은 빌드 |

백업·복구·감시·부하 리허설은 `docs/audit/PHASE4_REPORT.md`.

## Phase 2 (2026-12-15)

환경: Ubuntu 24.04, Node.js 22, Next.js 16.5.1, Prisma 7.10.1, PostgreSQL 17(docker), FFmpeg 6.1.1, Playwright 1.66.0

`bash scripts/test.sh` → **종료코드 0** (lint · typecheck · build · db · migrate-test · playwright 모두 PASS)

| 프로젝트 | 수 | 내용 |
|---|---|---|
| unit | 61 | 도메인 규칙(기존) + `server.spec.ts`(scrypt, 로그 마스킹, 파일 형식 검증을 ffmpeg로 만든 실제 파일로, 저장 경로 조작, SNS 검증) + `rate-limit.spec.ts`(운영 숫자 그대로 검사용 DB에서 10회 후 429) |
| api | 22 | `tests/api/security.spec.ts`: CSRF, 회원가입 검증, 세션 쿠키·DB 해시 저장, 로그인 실패 문구·요청 제한, IDOR(곡·음원·MR·챌린지·소명·증명), 운영자 접근 401/403, 정지 즉시 세션 끊김, 업로드 검증(400·413·경로 조작), 동일 해시 시스템 신고, SQL 주입 검색, 415/413, SNS URL(SSRF·중복·모집 마감), 음원 Range·nosniff, 감사 로그 불변(DB 트리거), 권리·게시중단 감사 기록, 통계, TEST 증명, 보상 자율 확인(금액 필드 없음), 보안 헤더, 상태 확인(BUILD_ID) |
| mobile-390 | 69 | 홈·탐색·상세·참여·등록·챌린지·MY·운영자 흐름을 실제 서버와 DB로. 검수 회귀 A01~A14를 서버 검증 기준으로 재작성 |
| pc-1440 | 31 | 같은 흐름의 PC 폭 |
| **합계** | **183** | 0 failed, 0 flaky |

- 검사 서버(3100)는 검사용 DB `singit_test`와 `var/uploads-test`를 쓰고, 시작 시 DB를 비우고 시연 데이터를 다시 넣는다(`tests/global-setup.ts`). 상태를 바꾸는 테스트는 자기 회원·곡·챌린지를 API로 새로 만든다.
- 서버 시각 조건(마감 경과)은 검사용 DB의 마감 시각을 UTC로 직접 바꿔 만든다(`tests/support/db.ts`).
- 검사 서버는 같은 IP에서 계정을 많이 만들기 때문에 요청 제한 배수를 20으로 둔다. 운영 숫자(배수 1)는 단위 테스트가 따로 확인한다.
- 브라우저 오류·콘솔 오류·실패한 요청은 모두 실패로 본다(CSP 적용 후에도 위반 0).

### 재시작 영속성 (수동, 2026-12-15)
`HOST=127.0.0.1 SINGIT_INSTANCE=persist SINGIT_DIST_DIR=.next-persist bash scripts/start.sh 3300`으로 개발 DB를 쓰는 서버를 띄움
→ API로 회원 가입·곡 업로드(곡 번호 1013, SHA-256 `a26afcde8a11…`)
→ `stop.sh`와 `db.sh down`(DB 컨테이너까지 정지) → `start.sh` 다시 실행
→ 같은 계정 로그인 200, 내 곡 관리에서 같은 번호·제목·해시, 음원 200(168,810 바이트). 확인 후 3300 서버를 정지했다.
- 이 검사로 개발 DB에 비공개 검사곡 1개와 검사 회원 1명(`persist_q6neny`)이 남아 있다(삭제는 사용자 승인 사항이라 지우지 않음).

### 기타 수동 확인
- `scripts/admin.sh create`: 가상 터미널에서 비밀번호가 화면에 표시되지 않고 계정이 생성됨(검사용 DB).
- 새 화면(로그인·MY·내 곡 관리·운영자·증명) 390/1440 캡처로 기존 디자인 토큰·부품과 일치 확인. 홈 화면은 변경 없음.

---

# Phase 1 검증 결과

실행일: 2026-12-14 · 환경: Ubuntu 24.04, Node.js 26.15.0, npm 11.21.3, Next.js 16.5.1, Playwright 1.66.0 (Chromium headless shell 160)

## 명령과 결과

`bash scripts/test.sh` → **종료코드 0**

| 단계 | 명령 | 결과 |
|---|---|---|
| lint | `npm run lint` (eslint, next core-web-vitals + typescript) | PASS, 경고 0 |
| typecheck | `npm run typecheck` (`next typegen && tsc --noEmit`) | PASS |
| build | `npm run build` | PASS (정적 + 부분 프리렌더) |
| 브라우저/단위 | `npx playwright test` (포트 3100) | **149 passed / 0 failed** |

재검수(R02) 대응 후 결과다. 같은 스위트를 수정본 검수 서버에도 실행했다: `E2E_BASE_URL=http://127.0.0.1:3001 npx playwright test` → 149 passed (`docs/audit/reaudit-fix/regression-on-3001.txt`). 검수 수정 직후(2026-12-14)에는 146 passed였다. 최초 Phase 1 결과는 88 passed였다. 최종 실행 후 전체 스위트를 2회 더 실행해 146/146(플래키 없음)을 확인했다. 빌드는 `SINGIT_DIST_DIR=.next-test`로 따로 만든다.

## 독립 검수 회귀 (2026-12-14)
- `tests/e2e/audit-fixes.spec.ts`: A01~A14 재현 경로를 실제 UI로 밟는다. 시각 경계는 `page.clock.setFixedTime`으로 고정한다. 오디오는 `src`·`currentTime`·`paused`·`readyState`와 문서 전체 `audio` 요소 수를 확인한다.
- `tests/e2e/responsive.spec.ts`: 탐색 행 가독성을 5개 폭에서 검사한다(제목 잘림·겹침 없음).
- `tests/unit/domain.spec.ts`: 마감 규칙, 참여 검사, 수정 허용 필드, 공개 규칙, SNS 단일 영상 양성·음성 목록.
- 수정 전 빌드에 같은 회귀 테스트를 실행한 결과 29개가 실패했다: `docs/audit/fix-screenshots/before-regression-run.txt`. 일부는 새 testid가 옛 빌드에 없어 실패한 것이다.
- 항목별 결과와 증거: `docs/audit/CLAUDE_FIX_REPORT.md`.

## 테스트 구성 (149개: unit 52 · mobile-390 66 · pc-1440 31)

아래 표는 최초 88개 기준이다. 검수 회귀 58개는 위 절에 정리했다.

| 프로젝트 | 수 | 내용 |
|---|---|---|
| unit | 26 | 목소리 N 정의, 커버 상태 전이, 권리 미확인 비공개, 챌린지 상태 전이·권한·선정 규칙, SNS URL 허용/거부(HTTP, 다른 호스트, 접미사 위장, 계정정보, 포트, IP, javascript:, 채널 루트, 빈 값), 매직바이트, 파일 검증, 파일명 경로 조작 |
| mobile-390 (Pixel 7, 390×844) | 36 | 홈 10개, 반응형 16개, 흐름 10개 |
| pc-1440 | 26 | 홈 10개 + 반응형 16개 |

모든 E2E 테스트는 fixture(`tests/e2e/fixtures.ts`)를 쓴다. 이 fixture는 `pageerror`·`console.error`·`requestfailed`·HTTP 4xx/5xx 중 하나라도 나오면 테스트를 실패시킨다. `net::ERR_ABORTED`(이동·prefetch·음원 교체로 인한 취소)는 ‘취소’로 따로 기록하고 실패로 보지 않는다. 의도한 실패(음원 차단, 없는 주소)는 테스트마다 `expectFailure(/URL 패턴/)`으로 명시한 것만 허용한다. 수집 결과는 테스트 annotation에 남는다.

### 홈 (`tests/e2e/home.spec.ts`)
- 원본 시안 데이터 표시(1005번, 목소리 5, 가사 한 줄, 첫 커버 대기 선택, 1007·1008·1009, DEMO)
- 곡 선택 시 상단만 갱신, **자동재생 없음**(조작 전 오디오 요소 0개)
- 미리듣기 재생·일시정지, **페이지 이동 후에도 재생 유지**
- 재생 중인 곡과 선택곡 구분 표시
- 음원 로딩 실패 → 오류 안내 → 복구 후 재시도 성공
- 미리듣기 음원 없는 곡 안내
- 번호 입력 모달: 없는 번호, 찾기·선택, Esc 닫기
- 예약 큐: 추가, 새로고침 후 유지, 빼기, “일정 예약이나 결제가 아님” 안내
- 키보드만으로 필터 변경·곡 선택, 포커스 링 표시
- 이 곡 부르기 → 선택곡 참여 화면

### 반응형 (`tests/e2e/responsive.spec.ts`) — 360/390/430/768/1440 각각
- 15개 경로(404 포함) 가로 넘침 없음
- 홈: 하단 도크가 조작부·목록 마지막 곡을 가리지 않음, 문서 자체는 스크롤되지 않음
- 서브 화면: 마지막 내용(신고 버튼)이 도크 위로 스크롤됨
- 주 메뉴 이동과 `aria-current`

### 흐름 (`tests/e2e/flows.spec.ts`)
- 첫 커버 등록: HTTP·비허용 호스트·미동의 거부 → 성공 → 곡 상태 “커버 모집 중, 목소리 1” → 홈 첫 커버 대기 목록에서 빠짐
- 모집 마감 곡은 등록 폼 없음
- 곡 등록: 확장자 위장 파일 거부, 실제 파일 SHA-256 일치, 동일 해시 경고, 필수 항목 오류, 등록 후 공개 목록 미노출
- 챌린지: 비소유자는 관리 패널 없음, open→selected 직접 전이 버튼 없음, 마감 → 선정 없이 확정 거부 → 선정 확정, 자율 확인 고지
- 챌린지 생성: 작성 중 저장 → 공개
- 신고 접수 → 운영자 화면 표시, 커버 게시중단 감사 로그
- 증명: 결제 비활성, TEST 증명서·“외부 타임스탬프 없음(미연동)”
- 로그인 → MY 탭(비공개 곡, 참여작, 증명 이력)
- 탐색: 번호, 창작자명, 커버 상태 필터

## 테스트 중 발견해 고친 실제 결함
1. **음원 로딩 실패 문구 오류**: 소스 로드 실패 시 `play()`가 `NotSupportedError`로 먼저 거부되어 “재생하지 못했어요”라는 모호한 문구가 나왔다 → 불러오기 실패 안내로 수정 (`src/lib/audio.ts`).
2. **탐색 URL 경쟁 상태(간헐 실패)**: 빠르게 입력한 뒤 필터를 바꾸면 렌더 시점의 이전 검색 파라미터로 URL을 덮어써 지운 검색어가 되살아났다 → 현재 `window.location.search` 기준으로 갱신, 검색어는 로컬 상태로 즉시 반영 (`ExploreView.tsx`). 재시도 설정으로 덮지 않고 원인을 고쳤다.
3. 테스트 쪽 선택자 모호성 3건(PC에서 숨겨진 가사 줄, 미니 플레이어 곡명 중복, “비공개” 문구 중복) 수정.

## 스크립트 검증 (수동 실행)
| 검사 | 결과 |
|---|---|
| `setup.sh` 2회 연속 | 두 번째는 “의존성이 최신입니다”로 건너뜀 |
| `start.sh` | 빌드 후 `http://localhost:3000` 200, PID·로그 기록 |
| `start.sh` 재실행 | “이미 실행 중” 안내, 종료코드 0 |
| 포트 3000을 다른 프로세스가 점유 | “다른 프로세스가 사용 중” 오류, 종료코드 1 |
| `stop.sh` | 기록된 프로세스 그룹만 종료, 같은 시점에 실행 중이던 무관한 `http.server`는 그대로 살아 있음 확인 |
| `stop.sh` 재실행 | “기록이 없습니다”, 종료코드 0 |

## 화면 캡처 검사
`node scripts/capture-screens.mjs` — 12개 경로 × 5개 폭 = 60장 + 원본 비교 1장, 캡처 중 콘솔 오류 없음. `docs/design/screenshots/`

## 검증하지 못한 것
- 실제 iOS Safari / Android Chrome 기기(가상 키보드 동작, safe-area 실기기 값). Chromium 모바일 에뮬레이션만 확인.
- Firefox, WebKit 엔진(브라우저 미설치).
- 스크린리더 실사용 테스트(구조·라벨·aria-live만 코드와 자동 테스트로 확인).
- 자동 접근성 엔진(axe) 미도입 — Phase 3 항목.

## Phase 2 독립 검수 수정 후 (2026-12-15)
- 명령: `source .run/p2fix-env.sh && bash scripts/test.sh`(검사 DB `singit_p2fix_test`, 저장소 `var/uploads-p2fix-test`, 빌드 `.next-test`, BUILD_ID `H6N4DQFfg6L0XzUNrchrK`)
- 결과: 종료코드 0, **208 passed**(unit 61 · api 34 · mobile-390 82 · pc-1440 31), 실패·건너뜀 0
- 새 회귀: `tests/api/phase2-fixes.spec.ts`(P2-01·02·04·05), `tests/api/contract-examples.spec.ts`(API 문서 예시), `tests/e2e/phase2-fixes.spec.ts`(P2-01~04 화면)
- 자세한 내용·수정 전 재현·캡처: `docs/audit/CLAUDE_PHASE2_FIX_REPORT.md`

## Codex 수정 검증(V-01~03) 대응 후 (2026-12-15)
- `source .run/p2fix-env.sh && bash scripts/test.sh` 종료코드 0, **214 passed**(unit 66 · api 35 · mobile-390 82 · pc-1440 31), BUILD_ID `BLGer3LvSjPOIYLB3sJ4j`
- 새 회귀: `tests/unit/queue-sync.spec.ts`(계정 전환·재로그인 저장 동기화 5개), `phase2-fixes` API `OWNER_MISMATCH`, E2E 계정 전환 강화. 자세한 내용 `docs/audit/CLAUDE_PHASE2_VERIFICATION_FIX_REPORT.md`

## Codex 재검수(RV-01) 대응 후 (2026-12-17)
- `source .run/rv01-env.sh && bash scripts/test.sh`(새 검사 DB `singit_rv01_test`) 종료코드 0, **222 passed**(unit 73 · api 35 · mobile-390 83 · pc-1440 31), BUILD_ID `2EfFkcoAVqQMU6N5K1AJz`
- 새 회귀: 단위 7개(계정 여러 번 전환), 브라우저 1개(A→B→A, 곡 ID·순서 비교). 자세한 내용 `docs/audit/CLAUDE_PHASE2_RECHECK_FIX_REPORT.md`

## Phase 3 (2026-12-17)

| 검사 | 명령 | 결과 |
|---|---|---|
| 전체 | `source .run/rv01-env.sh && bash scripts/test.sh` | 종료코드 0, **246 passed**(unit 74 · api 45 · mobile-390 93 · pc-1440 34), BUILD_ID `ouo48-OC1-rh0yfc9cM2k` |
| Firefox·WebKit | `bash scripts/test-browsers.sh` | 종료코드 0, **186 passed**(각 93) |
| 접근성(axe, WCAG 2.2 A·AA + 모범 사례) | `tests/e2e/a11y.spec.ts` | 390·1440px, 비로그인·회원·운영자 화면과 열린 창에서 위반 0(수정 1건 후). 판정 보류된 대비는 배경의 가장 불리한 색으로 직접 계산 |
| 실증 리허설 | `docs/audit/phase3/rehearsal.log` | 업로드·재생, 재시작, 백업, 빈 서버 복구, 장애 감지 통과 |
| 의존성 | `npm audit` | 0건 |

- Firefox·WebKit 전체 실행은 마지막 변경(`X-Powered-By` 제거, 점검 스크립트 문구) 직전 빌드에서 했다.
- 검증하지 못한 것: 실제 iPhone·Android 기기, 스크린리더 실사용, 부하·장시간 운영, 인터넷 공개 환경. WebKit은 사파리와 같은 엔진 계열이지만 iOS 사파리 자체는 아니다.

## 회원 탈퇴·비밀번호 재설정 (2026-12-17, D-46·D-47)

| 검사 | 결과 |
|---|---|
| `bash scripts/test.sh` | 종료코드 0, **257 passed**(unit 74 · api 53 · mobile-390 96 · pc-1440 34), BUILD_ID `SI_JEaU3D7mryl2eN-j2d` |
| `bash scripts/test-browsers.sh` | 종료코드 0, **192 passed**(Firefox 96 · WebKit 96), 같은 빌드 |
| 실증 컨테이너(`singit-drill`) | 기존 데이터 위 마이그레이션, 컨테이너 안 검사용 SMTP로 재설정 전 과정, 앱·프록시 로그에 토큰·이메일 없음 |
| `npm audit` | 0건 |

검증하지 못한 것: 실제 메일 업체를 통한 발송(TLS 접속·인증·스팸 분류), 실제 법률 기준에 맞는 보관 기간.

### 메일 등록 명령 (2026-12-17)
`bash scripts/test.sh` 종료코드 0, **260 passed**(unit 76 · api 53 · mobile-390 97 · pc-1440 34), BUILD_ID `dmI7R0NUeGUygTtMcyFc6`. Firefox·WebKit은 계정 화면 검사만 다시 실행해 8 passed. 실증 구성에서 등록·잘못된 값 거부·해제·미등록 시 `mailReady:false`를 확인했다. 시험 메일은 로컬 검사용 서버로만 보냈다.
