# CLAUDE_PHASE2_FIX_REPORT — Phase 2 독립 검수(P2-01~06) 수정 보고

- 지시: `docs/audit/CLAUDE_PHASE2_FIX_PROMPT.md` / 검수: `docs/audit/CODEX_PHASE2_AUDIT.md` (대상 커밋 `6dc95ef`, BUILD_ID `9L9dlO8_rXdlvGkguG7Ul`)
- 작성: 2026-12-15, 브랜치 `phase2`. 커밋은 이 보고서를 포함한 `phase2` 브랜치의 다음 커밋(`6dc95ef` 이후).
- Phase 3·결제·외부 타임스탬프·보상 중개·배포는 하지 않았다.
- **정정(2026-12-15, Codex 검증 `CODEX_PHASE2_FIX_VERIFICATION.md` 반영)**: 이 보고서의 P2-03 결론(계정 전환)과 `STALE`·“최근 1,000곡” 설명은 부정확했다. 원문은 아래에 그대로 두고 해당 줄에 정정 표시를 달았다. 재수정 결과는 `docs/audit/CLAUDE_PHASE2_VERIFICATION_FIX_REPORT.md`.

## 1. 검증 환경

| 항목 | 값 |
|---|---|
| 수정 후 검사 주소 | `http://localhost:3100`(Playwright가 띄운 검사 서버, `127.0.0.1`) — 검사가 끝나면 내려감 |
| 수정 후 BUILD_ID | 전체 회귀 `bash scripts/test.sh`: `.next-test/BUILD_ID` = `H6N4DQFfg6L0XzUNrchrK` / 화면 캡처: `/api/health` = `dQLsnwL-uie4tF8yW86hs`(캡처 뒤 `src` 변경 없음, test.sh가 같은 소스를 다시 빌드) |
| 검사 DB | **`singit_p2fix_test`**(새로 만든 검사 DB) + 저장소 `var/uploads-p2fix-test`. 기존 `singit_test`·`var/uploads-test`는 Codex 검수 증거가 있어 초기화하지 않았다 |
| 수정 전 재현 | 커밋 `6dc95ef`를 임시 worktree(세션 임시 폴더)에서 빌드, 검사 서버 `localhost:3600`, DB `singit_p2old_test`, BUILD_ID `x4SZBMaPGkRxXbsSPCAT3`. worktree는 끝난 뒤 제거 |
| 마이그레이션 검증 | 감사 증거 DB 덤프를 복원한 사본 `singit_auditcopy_test` |

기존 서버·데이터 보존:
- `0.0.0.0:3000`(Phase 1 빌드)·`127.0.0.1:3001`(재검수 빌드)은 종료·교체하지 않았다(작업 끝에 두 포트 모두 그대로 열려 있음을 확인).
- 개발 DB(`singit`)는 쓰지 않았다(`start.sh`·`db.sh migrate` 미실행). 새 마이그레이션 2개는 개발 DB에 **아직 적용되지 않았다** — 다음 `start.sh` 실행 때 적용된다.
- `singit_test`: 마이그레이션 3개 그대로, P2AUDIT 곡 3개, 마지막 감사 로그 2026-12-14 23:13:58(검수 시점) 그대로. 작업 전 백업 `var/backups/singit_test-codex-p2-audit-20261215.dump`, `var/backups/uploads-test-codex-p2-audit-20261215.tgz`(git 제외, 권한 600).
- 이전 보고서·캡처(`docs/audit/CODEX_*`, `phase2-screenshots/`, `fix-screenshots/`, `reaudit-fix/`)는 수정·삭제하지 않았다. 이번 증거는 새 폴더 `docs/audit/phase2-fix/`.
- 내가 띄운 3100번 서버(예시 curl 실행용)는 PID로 종료했다.
- 새로 만든 검사 DB 3개(`singit_p2fix_test`·`singit_p2old_test`·`singit_auditcopy_test`)는 지우지 않았다(삭제는 승인 사항). 모두 `_test` DB이고 운영 데이터 없음.
- 운영자 자격증명·세션 쿠키·CSRF 토큰은 로그·보고서·캡처에 남기지 않았다(예시 실행 기록에서 CSRF는 “(생략)”으로 치환, 비밀번호는 `.env`에서 읽어 표준입력으로만 전달).

## 2. 실행한 명령과 결과 (이번 작업에서 직접 실행)

| 명령 | 결과 |
|---|---|
| `source .run/p2fix-env.sh && bash scripts/test.sh` (lint→typecheck→build→db→migrate-test→Playwright) | **종료코드 0. 208 passed, 0 failed, 0 skipped** (unit 61 · api 34 · mobile-390 82 · pc-1440 31). 로그 `.run/p2fix-testsh.log` |
| 위 실행 직전 회차 | 22 failed: 새 계약 테스트가 마감 30일 챌린지를 만들어 홈 기본 선택곡(마감이 가장 가까운 챌린지 곡)을 바꿈 → 다른 검사와 같은 120일로 고침(기대값은 그대로). 아래 4장 |
| `npx playwright test tests/e2e/phase2-fixes.spec.ts --project=mobile-390 --repeat-each=3` | 39 passed (3회 반복, 흔들림 확인) |
| `npx playwright test -c playwright.capture.config.ts` | 1 passed — 5폭 × 14화면 캡처 70장, 예상 밖 콘솔·네트워크 실패 0건 |
| 수정 전 재현 스크립트(`6dc95ef`) | 결과 `docs/audit/phase2-fix/before-fix-repro-6dc95ef.json` |
| `TEST_DATABASE_URL=…/singit_auditcopy_test bash scripts/db.sh migrate-test` | 새 마이그레이션 2개 적용 성공, 전후 비교 `docs/audit/phase2-fix/migration-backfill-auditcopy.txt` |
| `docs/API.md` 예시 curl을 그대로 실행 | 가입·곡 등록·(운영자 권리 확인)·챌린지·커버 모두 성공, `docs/audit/phase2-fix/api-doc-examples-run.txt` |

이전 보고서의 숫자(183 passed 등)는 옮겨 적지 않았다. 회귀 기대값을 약화하거나 테스트를 지우거나 재시도를 넣지 않았다(Playwright `retries: 0` 그대로). 기존 테스트 변경은 새 계약을 따르도록 요청 본문·화면 조작을 바꾼 것뿐이다(4장).

## 3. 항목별 결과

### P2-01 (P1) 게시물의 모든 제재 원인 반영
- **원인**: 신고 하나의 처리(`restore`/`dismiss`)가 게시물 상태를 직접 `active`/`valid`로 바꿨다(`reports.ts` `applyTargetEffect`). 남은 다른 신고·운영자 직접 숨김을 보지 않았다.
- **수정 전 재현**(`6dc95ef`, 위 JSON):
  - A·B 게시중단 후 A만 소명 수용 → B가 `taken-down`인데 비회원 상세 **200**.
  - 커버 검토 중 2건 중 1건 기각 → 커버 **`valid`**.
  - 감사 DB 사본의 곡 1055도 같은 상태: `active`인데 신고는 `restored,taken-down`.
- **정책·데이터 모델**(D-38):
  - 신고별 상태와 게시물 공개 여부를 분리하고, 게시물 상태는 제재 원인에서 계산한다.
  - 곡: `adminHidden` 또는 상태가 `taken-down`/`appealed`인 신고가 있으면 `taken-down`. 공개에는 권리 확인 완료도 필요하다.
  - 커버: `adminRemoved` 또는 같은 신고 → `removed`. 그렇지 않고 `reviewing` 신고가 있으면 `reported`(목소리 수 제외).
  - 계산은 처리와 같은 트랜잭션 안에서, 대상 곡·커버를 `SELECT … FOR UPDATE`로 잠근 뒤 한다. 동시 처리는 직렬화되고, 이미 바뀐 신고는 409 `STALE`. **[정정 V-02] 잠근 뒤 허용되지 않는 상태면 409 `INVALID_TRANSITION`이 먼저이고, `STALE`은 조건부 갱신 0건일 때다.**
  - 별도 제재 테이블은 만들지 않았다. 신고 행이 이미 원인 기록이어서, 운영자 직접 처리만 플래그로 더했다.
  - 운영자 숨김/해제는 `adminHidden` 토글이다. 신고로 내려간 곡을 이것으로 풀 수 없다(409 `NO_CHANGE`).
  - 알림과 응답은 “소명 수용”과 “실제 공개”를 구분한다. 응답 `target: {state,isPublic,blockers}`; 알림 예: “소명이 받아들여졌어요. 다만 게시중단·소명 중인 신고 1건 때문에 아직 공개되지 않아요.”
- **파일**:
  - `src/server/services/moderation.ts`(신규), `reports.ts`, `admin.ts`, `songs.ts`(`sanctionsFor`)
  - `serialize.ts`, `types.ts`
  - 화면: `ProofAdminViews.tsx`(결과 문구·제재 원인·숨김 해제 버튼), `AccountViews.tsx`(내 곡 관리 남은 제재 목록·신고별 소명 칸)
  - 마이그레이션 `prisma/migrations/20261215010000_moderation_sources`, 시드 `scripts/lib/demo-seed.ts`
- **수정 후**(`tests/api/phase2-fixes.spec.ts`, `tests/e2e/phase2-fixes.spec.ts`, 모두 통과):
  1. A만 수용 → 상세·음원 404, 카탈로그·검색에 없음. 당사자 알림은 ‘아직 공개되지 않아요’. B까지 수용한 뒤에만 200과 ‘다시 공개됐어요’.
  2. 권리 보완 요청 곡은 신고가 모두 해소돼도 비공개다(blocker “권리 정보 보완 요청”).
  3. 커버: 검토 중 2건 중 1건 기각 → `reported` 유지, 공개 응답도 `reported`. 게시중단 2건 중 1건 수용 → `removed` 유지. 둘 다 수용 → `valid`.
  4. 운영자 숨김은 신고 소명 수용으로 풀리지 않는다. 신고로 내려간 곡의 ‘숨김 해제’는 409. 숨김 해제 후 남은 원인이 없으면 공개.
  5. 동시 처리 3회 반복:
     - 소명 두 건을 동시에 수용 → 최종 `active`. ‘다시 공개’ 알림 정확히 1건, ‘다만…’ 알림 1건. `song.moderate` 감사 로그는 `[taken-down, active]`.
     - 복구와 다른 신고의 게시중단을 동시에 → 최종 상태 = 남은 원인으로 계산한 값 = 마지막 감사 로그 `toState`.
  6. 화면: 운영자 사유 입력 후 “소명 수용 처리했어요. 다만 게시물은 게시중단·소명 중인 신고 1건 때문에 아직 비공개예요.” 창작자 곡 관리에 남은 신고와 소명 칸, 알림 화면에 같은 문장, 비회원은 “없는 곡이거나 공개되지 않은 곡이에요.”
- **증거**: `docs/audit/phase2-fix/screens/06-*`·`07-*`·`08-*`·`09-*`·`10-*`(5폭)
- **API·UI·곡·커버 일치**: 같은 계산 함수가 API 응답·DB 상태·알림·감사 로그를 만든다. 화면은 그 응답을 표시한다(위 E2E가 화면 문구와 API를 함께 확인).

### P2-02 (P1) 커버 조건 동의 서버 강제·기록
- **원인**: 서버 스키마에 `agree`가 없었다. 화면 체크만으로 막고 기록을 남기지 않았다.
- **수정 전 재현**: `agree` 누락·`false` 모두 **201**(커버 생성).
- **정책·모델**(D-39):
  - `agree: z.literal(true)`: 누락·false·`"true"`·1·null은 400 `fields.agree`이고 아무것도 만들지 않는다.
  - 커버에 `consent=agreed`, `consentAt`(서버 UTC), `consentTerms`(당시 곡 조건 원문), `consentTermsSha256`을 남긴다. 사용자는 `singerId`.
  - 화면이 보낸 `agreedTerms`가 현재 조건과 다르면 409 `TERMS_CHANGED`. 화면은 체크를 풀고 새 조건을 보여 준다.
  - 감사 로그 meta에 해시를 남긴다.
  - 기존 커버는 `legacy-unknown`이고 시각·조건은 비워 둔다(소급 기록 안 함). DB CHECK: `agreed`면 세 값이 모두 있어야 한다.
  - 공개 응답에는 동의 기록이 없다(가창자 본인·운영자만).
- **파일**:
  - `covers.ts`, `serialize.ts`, `SingView.tsx`(체크 값과 조건 전송)
  - `ProofAdminViews.tsx`(운영 커버 탭에 동의 기록 표시)
  - 마이그레이션 `20261215010100_cover_consent`
- **수정 후**:
  - 거부 5종은 400. 거부 뒤 커버·알림·`cover.create` 감사 로그 개수가 그대로다.
  - `true` → 커버, 알림, 로그 각 +1. 기록된 해시 = SHA-256(조건), 시각은 요청 시각 ±60초.
  - 곡 조건을 바꿔도 당시 조건이 남는다. 바뀐 뒤 옛 조건으로 제출하면 409.
  - 시연 커버는 모두 `legacy-unknown`, 시각은 null.
  - 브라우저: 체크 없이 제출하면 요청 0건과 안내 문구. 체크하고 제출하면 요청 1건(`agree:true`)이 가고 DB에 `agreed`.
  - 감사 DB 사본의 커버 37개는 모두 `legacy-unknown`, `consentAt` 0건.
- **증거**: `screens/11-admin-cover-consent-*`, `screens/12-cover-no-consent-*`

### P2-03 예약 저장 실패·응답 순서
- **원인**: `.catch(() => undefined)`로 저장 실패를 삼켰다. 요청이 겹쳐 늦은 응답이 최신 의도를 덮을 수 있었다. 불러오기 실패를 빈 목록으로 여겼다.
  - 작업 중 추가 발견: 로그인 직후 서버 목록을 받기 전에 예약을 누르면 ‘화면의 빈 목록 + 1곡’을 저장해 기존 예약을 덮어썼다(`boot`가 불러오기 상태를 두지 않음). 함께 고쳤다.
- **정책**(D-40):
  - 상태 `loading / idle / saving / error / load-error`. `saved`는 서버가 확정한 목록이다.
  - PUT은 한 번에 하나. 저장 중에 바뀌면 끝난 뒤 최신 목록을 다시 보낸다.
  - 실패하면 도크 위와 예약 시트에 “…저장하지 못했어요. 지금 보이는 예약 목록은 아직 저장되지 않았어요.”와 다시 시도·되돌리기를 보여 준다. 401이면 다시 로그인 링크도.
  - 불러오기 실패는 저장을 막고 ‘다시 불러오기’를 보여 준다. 시트에 ‘예약 없음’을 표시하지 않는다.
  - 불러오는 중에 누른 예약은 불러온 목록 위에 순서대로 적용한 뒤 저장한다.
  - 계정이 바뀌면 이전 응답을 버린다.
- **파일**: `src/lib/store.ts`, `src/components/QueueSyncNotice.tsx`(신규), `Dock.tsx`, `QueueSheet.tsx`
- **수정 후**(E2E):
  - 저장된 2곡에서 세 번째를 예약하고 PUT을 네트워크 오류·401·429·500으로 각각 실패시킨다. 각각 안내가 뜨고 서버에는 2곡 그대로다.
  - 다시 시도(PUT 200) 후 서버 3곡, 새 브라우저 컨텍스트에서 ‘예약 3곡’.
  - 되돌리기 → 서버 목록으로.
  - 첫 PUT을 1.5초 늦추고 그 사이 취소 → 동시 PUT 최대 1개, 총 2회, 최종 서버·화면 모두 최신 의도.
  - GET 500 → 예약해도 저장 안 됨, 다시 불러오면 2곡.
  - GET 2초 지연 중 예약 → 서버 3곡(덮어쓰지 않음).
  - 저장 중 로그아웃하고 다른 계정으로 로그인 → 이전 계정의 늦은 응답이 새 계정 화면·서버를 바꾸지 않는다. **[정정 V-01] 이 검사는 B 로그인 후 새 예약을 만들지 않고 페이지를 다시 불러와, A 요청 중 B의 새 변경이 저장되지 않는 결함을 놓쳤다. 재수정·강화된 검사는 새 보고서 참조.**
- **증거**: `screens/02-queue-save-error-*`, `03-queue-save-error-sheet-*`, `04-queue-401-*`

### P2-04 조건 적용 뒤 페이지 제한
- **원인**: 서버가 `take: limit`으로 자른 뒤 메모리에서 필터했다. 탐색 화면은 200개를 받아 상태를 다시 걸러, 경계 뒤의 곡이 사라졌다.
- **수정 전 재현**: 같은 검색어 A(커버 있음)·B(첫 커버 대기), `waiting-first&limit=1` → **`[]`**(기대 B).
- **정책**(D-41):
  - 검색어·장르·`filter`·`status`(recruiting·waiting-first·closed)를 모두 Prisma where로 DB에서 적용한다.
  - 곡 번호 오름차순, 커서 = 마지막 번호, 응답 `page.nextCursor`.
  - 탐색은 50곡씩 ‘더 보기’. 다음 페이지가 있으면 곡 수를 `N+`로 표시. 빈 상태는 결과도 다음 페이지도 없을 때만.
  - 상태 정의를 화면·서버가 같게 맞췄다: 모집 중 = open(첫 커버 대기 포함), 첫 커버 대기 = open + 유효 커버 0, 모집 마감 = closed.
  - 홈 1,000곡 제한은 유지(승인 홈 동작). 번호 입력 키패드는 캐시에 없는 번호를 서버에서 찾는다. UX는 `PRODUCT_SPEC.md`·`DECISIONS.md` D-41에 기록.
- **파일**: `songs.ts`, `ExploreView.tsx`, `NumberPad.tsx`, `ui.tsx`
- **수정 후**:
  - A/B `limit=1` → B. recruiting `limit=1` → A, 커서로 B. closed는 0개.
  - 205곡 중 `limit=200` 다음 커서로 나머지 5곡.
  - 브라우저: 120곡이 50 → 100 → 120으로 끝까지 보이고 마지막 곡도 보임. 진짜 없는 조건(closed)에서만 빈 상태.
  - 홈 캐시에 없는 새 번호를 번호 입력으로 선택.
  - 기존 제목·번호·창작자·장르·상태 조합 회귀(`security.spec.ts`, `flows.spec.ts`) 통과.
- **증거**: `screens/13-explore-more-*`, `14-explore-empty-closed-*`

### P2-05 운영 처리 사유 계약
- **원인**: 서버가 게시중단·기각 등의 사유를 선택으로 받았고, 화면은 일반 동작 이름을 사유처럼 기록했다.
- **수정 전 재현**: 사유 없는 takedown **200**, 공백 사유 dismiss **200**.
- **정책**(D-42):
  - 사유 필수(공백 제외 2자 이상, 화면·API 같은 기준): takedown·dismiss·restore·uphold, 권리 보완 요청, 곡·커버 숨김/해제, 챌린지 취소, 회원 처리.
  - 예외: 검토 시작(사유 없으면 “검토 시작”으로 기록), 권리 확인 완료.
  - 화면은 칩 → 사유 입력 → ‘확정’ 순서이고, 2자 미만이면 확정 버튼이 꺼진다.
- **파일**: `reports.ts`, `admin.ts`, `ProofAdminViews.tsx`
- **수정 후**:
  - 누락·""·"   "·" a "는 400이고 신고 상태와 감사 로그 수가 그대로다(takedown·dismiss·restore·uphold).
  - 검토 시작은 사유 없이 200.
  - 유효한 사유는 감사 로그(`소명 검토 결과 게시중단 유지: …`), 당사자 알림, 내 곡 관리 신고 이력에 남는다.
  - 화면 E2E: 사유 없이는 확정이 꺼져 있고, 입력 후 처리된다.
- **증거**: `screens/08-admin-reason-required-*`

### P2-06 문서 정합
- `PROGRESS.md`: 알려진 제한을 갱신했다(localStorage 전용·시연 권한·알림 없음 문구는 “Phase 1 기준 기록”으로 표시). 검수 수정 절을 추가했다.
- `PRODUCT_SPEC.md`·`USER_FLOW.md`·`STORYBOARD.md`:
  - Phase 1 기록은 날짜·범위를 표시해 유지했다.
  - “Phase 2 현재 동작”, 로그인·예약 저장, 커버 동의, 신고·소명 흐름, 변경 화면 절을 추가했다.
- `API.md`:
  - 곡 등록 multipart 필드를 실제와 맞췄다(`meta` 없음). `deadlineDate`, 큐 최대 100, `agree`·`agreedTerms`·`TERMS_CHANGED`를 반영했다.
  - 사유 계약, 공개 판단, `status`·`cursor`·`page.nextCursor`, 캐시 정책(`no-store`, 음원 `private, no-cache`)을 적었다.
  - 실행 가능한 curl 예시와 빌드 확인 방법을 넣었다. :3000·:3001이 이전 단계 빌드라는 점도 적었다.
- `DATABASE.md`(새 열·마이그레이션·기존 데이터 처리), `DECISIONS.md`(D-38~42), `INSTALLATION.md`(다른 검사 DB, 캡처, 빌드 확인), `CLAUDE.md`(파생 상태·예약 저장 규칙, 검사 DB 보존).
- 계약 테스트 `tests/api/contract-examples.spec.ts`가 문서 예시 본문을 그대로 보내 확인한다:
  - multipart 필드, 옛 `meta`는 400
  - `deadlineDate` → 한국시간 23:59:59, 옛 `deadline`은 400
  - `agree:"true"`는 400, `true`는 201
  - 큐 100은 200, 101은 400
  - `cache-control: no-store`
- 예시 curl을 실제로 실행한 기록: `phase2-fix/api-doc-examples-run.txt`.

## 4. 기존 테스트 변경(약화 없음)
- 커버 등록 요청에 `agree: true` 추가: `tests/support/api.ts addCover`, `security.spec.ts`, `audit-fixes.spec.ts`.
- 게시중단 API 호출에 사유 추가.
- 화면 게시중단은 사유 입력 → ‘게시중단 확정’으로 바꿨다(`flows.spec.ts`에 “사유 없이는 확정이 꺼져 있다” 확인 추가). `audit-fixes.spec.ts` A02의 기대 문구는 “게시중단 처리했어요. 게시물은 비공개예요.”
- `security.spec.ts` 통계 테스트:
  - 다른 검사가 병렬로 곡을 바꿔 운영 개요와 카탈로그를 서로 다른 순간에 세던 문제(이번 첫 실행에서 224 대 225로 실패)를 고쳤다.
  - 측정 전후 DB 공개 곡 수가 같은 구간에서만 비교한다. 그 구간 안에서 값이 다르면 그대로 실패하고, 10번 안에 구간을 못 얻어도 실패한다.
  - 비교 대상에 DB 실제 값이 추가돼 이전보다 엄격하다.

## 5. DB 모델 변경과 기존 데이터 처리
- 새 마이그레이션 2개뿐이다. 기존 마이그레이션은 수정하지 않았고 `migrate reset`도 하지 않았다.
- 감사 DB 사본에서 확인(`migration-backfill-auditcopy.txt`):
  - 정정은 곡 1055 한 건: `active → taken-down`. 감사 로그 `mig_p2_01_song_…`(행위자 ‘시스템’, 사유 “게시중단·소명 중인 신고가 남아 있어 비공개로 정정”).
  - 신고 없이 내려간 곡 1017은 `adminHidden=true`.
  - 나머지 상태는 변화 없음. 공개로 바꾸는 정정은 하지 않는다.
  - 커버 37개 모두 `legacy-unknown`, 동의 시각 0건.
- 개발 DB에는 아직 적용 전이다(서버를 재시작하지 않았음). 적용하면 같은 규칙으로 정정과 감사 로그가 남는다.

## 6. 화면 캡처 (`docs/audit/phase2-fix/screens/`, 360×800·390×844·430×932·768×1024·1440×900)

| 번호 | 화면 |
|---|---|
| 01 | 홈(승인 디자인 유지) |
| 02·03 | 예약 저장 실패(도크·시트) |
| 04 | 401 |
| 05 | 권한 없음 |
| 06 | 남은 제재(창작자) |
| 07 | 비회원 차단 |
| 08 | 사유 입력 |
| 09 | 소명 수용 후 아직 비공개 |
| 10 | 운영 곡 제재 원인 |
| 11 | 커버 동의 기록 |
| 12 | 동의 없음 |
| 13 | 더 보기 |
| 14 | 진짜 빈 상태 |

`events.json`의 콘솔·네트워크 판정:
- 의도한 실패 15건: PUT 500 ×5, PUT 401 ×5(가로챈 응답), 비공개 곡 GET 404 ×5.
- 예상 밖 0건, 취소 0건.
- 전체 페이지 캡처에서는 고정 하단 도크가 페이지 중간에 그려진다(캡처 방식의 특성이며 실제 화면에서는 하단 고정).

## 7. 미검증·남은 제한
- 운영자 숨김과 신고 소명이 겹치는 경로의 수정 전 재현: 옛 코드는 숨긴 곡에 신고를 받지 않아(404) 재현 스크립트로 만들지 못했다. 수정 후 동작은 회귀 테스트로 확인했다.
- 동시성은 같은 서버의 병렬 요청으로 확인했다. 여러 서버 인스턴스·DB 장애 중 처리는 검증하지 않았다(행 잠금은 DB 수준이라 인스턴스 수와 무관하게 동작해야 하지만 실측하지 않음).
- 실기기 iOS/Android, Firefox/WebKit 미검증.
- 홈 선곡기는 최근 1,000곡 캐시(번호 입력·탐색으로 보완). **[정정 V-03] 실제는 곡 번호 오름차순 첫 1,000곡(로그인 시 내 비공개 곡 포함)이라 번호가 큰 곡이 캐시 밖이다.** 홈 목록 자체의 페이지 넘김은 승인 디자인 변경이라 하지 않았다.
- 알림은 화면 안 알림만(이메일·푸시 없음).
- 새 검사 DB 3개와 `var/uploads-p2fix-test`는 남겨 두었다(정리 여부는 사용자 결정).
