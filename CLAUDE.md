@AGENTS.md

# SINGIT 작업 규칙

진행 단계: **Phase 4(공개 전 남은 항목 중 로컬 작업) 완료, 사용자 확인 대기. 인터넷 공개·결제·외부 타임스탬프는 승인 전 금지.** 현재 상태와 다음 할 일은 `docs/PROGRESS.md`.

## 우선순위 (충돌 시 위가 이김)
1. `specs/MASTER_V1.0.md` — 원 지시문. 제품 정책 변경 금지 항목 포함.
2. 승인된 홈 디자인 (`docs/reference/home-reference.webp` + `docs/DESIGN_SYSTEM.md`). 승인 후에는 홈 UI 변경 금지. 외부 스킬도 이를 바꿀 권한이 없다.
3. 프로젝트 스킬: `singit-product` > `singit-security` > `singit-design` > `singit-qa`
4. 외부 스킬 (역할과 출처는 `docs/SKILLS.md`)

## 절대 하지 않는 것
- 보상금 수납·예치·정산·지급·보증·보상 비례 수수료 구현 (보상은 당사자 직접, 표시는 "창작자 제안"과 "당사자 자율 확인"뿐)
- 실제 결제·외부 신뢰 타임스탬프 활성화 (승인 전). 시연 증명서는 반드시 TEST 표시
- 서버가 사용자 입력 URL로 요청 보내기 (SSRF). SNS URL은 `validateSnsUrl` 허용 호스트+HTTPS만
- 자동재생. `play()`는 사용자 조작 핸들러에서만
- 시연 fixture(`src/lib/demo/`)를 운영 데이터와 섞기. 화면 코드는 fixture를 import하지 않는다(시드 `scripts/lib/demo-seed.ts`만, `isDemo=true`)
- 기존 마이그레이션 수정·삭제, `migrate reset`·볼륨 삭제 등 데이터 삭제(사용자 승인 사항). 스키마 변경은 새 마이그레이션으로만
- 테스트를 지우거나 건너뛰어 통과시키기, 미구현을 완료로 보고하기
- `pkill`/`pgrep -f` 같은 이름 패턴으로 프로세스 종료 (자기 셸까지 죽인 전례 있음). 서버 종료는 `scripts/stop.sh`만

## 코드 지형에서 알기 어려운 것
- Next.js 16.5 + `cacheComponents: true`: 페이지에서 `params`를 await하지 말고 `<Suspense>` 안 클라이언트 컴포넌트에서 `use(params)`. 동적 라우트는 fixture로 `generateStaticParams` 제공.
- 상태는 zustand `persist` + `skipHydration`. 복원은 `ClientBoot`가 마운트 후 수행하므로 SSR 첫 렌더와 일치한다. localStorage 값에 의존하는 표시는 `hydrated` 확인 후.
- 오디오는 `src/lib/audio.ts`의 단일 `HTMLAudioElement`(원곡·MR 모두, `mode`로 구분). `document.body`에 붙는다. 페이지 안에 `<audio>`를 새로 두지 않는다: Next.js(cacheComponents)는 이전 화면을 `display:none`으로 숨겨 보존하므로 페이지 안 미디어는 숨은 채 계속 재생된다. 소스 로드 실패는 `play()`가 `NotSupportedError`로 먼저 거부된다.
- 숨겨 보존된 화면 때문에 같은 testid가 문서에 둘 이상 있을 수 있다. E2E는 `filter({ visible: true })`로 고르고, 폼 id·radio name은 `useId`로 만든다. 열린 모달은 `useLayoutEffect` cleanup에서 닫는다.
- 공개 여부는 `isPublic`(권리 확인 + 게시중단 아님) 하나로만 판단한다. 챌린지 참여 가능 여부는 상태 문자열이 아니라 `isAcceptingEntries`(마감 시각 포함). 렌더 중 현재 시각은 `useNow`, 이벤트 핸들러에서는 `eventNow`/`Date.now()`.
- 시각 비교·정렬은 ISO 문자열이 아니라 `Date.parse` 숫자로(`…Z`와 `….000Z`는 같은 시각, 재검수 R02).
- fixture 구조를 바꾸면 `store.ts`의 persist `name` 버전을 올린다(오래된 localStorage가 덮어씀).
- 테스트 톤을 다시 생성하면 SHA-256이 바뀐다 → fixtures와 `tests/` 기대값 갱신.
- 서버 규칙은 `src/server/services/*`, 화면과 같은 판단은 `src/lib/domain.ts`를 서버도 import해 재사용한다. 스토어는 API 캐시이고 목록에서 빠진 곡은 `unavailable`.
- DB 시각은 `timestamp(3)`에 UTC. `pg`로 직접 쓸 때 JS Date를 넘기면 로컬(KST)로 저장된다 → UTC 문자열 + `::timestamp`.
- 게시물 공개 상태(`Song.moderationStatus`, `Cover.status`)는 제재 원인에서 계산한 파생 값이다. 직접 update하지 말고 `services/moderation.ts`의 `recomputeSong`/`recomputeCover`를 같은 트랜잭션에서 호출한다(신고 하나 처리로 다른 제재를 지우면 안 됨, 검수 P2-01).
- 예약 저장은 `store.ts`의 `flushQueue`만 쓴다(로그인 세션 세대별 PUT 하나씩, `ownerId` 포함, 실패를 `queueSync`로 표시). 계정이 바뀌면 `resetQueueSync`로 세대를 올린다. 끝나지 않은 저장은 `queueInflight`(Set)에 전부 남기고 같은 계정의 것이 모두 끝난 뒤 보낸다(재검수 RV-01). `ownerId`는 순서를 보장하지 않는다. `.catch(() => undefined)`로 저장 실패를 삼키지 않는다.
- E2E 서버(3100)는 검사용 DB `singit_test`·`var/uploads-test`를 쓰고 시작 시 비운다. 보존할 데이터가 있으면 `TEST_DATABASE_URL`(`singit_…_test`)·`TEST_STORAGE_DIR`(`var/uploads-…-test`)로 다른 검사 DB를 쓴다(`docs/INSTALLATION.md`). `singit_test`에는 Codex Phase 2 검수 증거가(백업 `var/backups/`), `singit_p2fix_test`에는 재검수 기록이 있다. 상태를 바꾸는 테스트는 `tests/support/api.ts`로 자기 데이터를 만든다. Playwright를 직접 돌리기 전 `SINGIT_DIST_DIR=.next-test npm run build`.
- 홈은 화면 높이 664px(아이폰 사파리)·553px에서도 조작부가 도크 위에 있어야 한다. 844px에서만 보고 판단하지 않는다(D-45).
- 여러 사람 테스트 서버(3002, `SINGIT_INSTANCE=mine`)는 다른 기기가 `http://` 주소로 들어온다. 이때 `crypto.subtle`·`navigator.clipboard`가 없다: localhost에서만 보고 판단하지 않는다(D-52).
- MR은 필수이고 한 번이라도 권리 확인되면 영구 고정된다(`Song.mrLockedAt`, 권리 상태와 별개, D-53). `Song.mrId`를 바꾸는 곳은 `setMr`뿐이고, 운영자 확인(`reviewRights`)은 요청의 `mrId`가 지금 MR과 같을 때만 된다(둘 다 곡 행 잠금). DB 제약: confirmed면 MR 필수 — 검사용으로 곡 행을 직접 넣을 때도 MR을 함께 넣는다(`tests/support/db.ts`). MR 버전 관리는 없다(STUDIO가 이 전제를 쓴다).
- 새 API 라우트가 로그인 없이 열려야 하면 `tests/api/coverage.spec.ts`의 `PUBLIC`에 이유와 함께 적는다.
- 감사 로그를 화면·API에 내보낼 때는 `readAudit`만 쓴다(탈퇴한 회원의 이름을 가림, D-46). `auditLog`를 직접 조회하면 이름이 샌다.
- 약관 문구는 `src/content/legal.ts`가 원본. 문구를 바꾸면 `LEGAL_VERSION`도 바꾼다(동의 기록의 기준, D-48). `final`로 바꾸는 것은 법률 검토 뒤 사용자만 정한다.
- 새 표를 추가하면 실증의 앱 계정 권한은 `scripts/db-role.ts`가 준다. 추가만 해야 하는 기록이면 그 파일의 REVOKE에 넣는다(D-49).
- 메일은 `src/server/mail.ts`로만 보낸다. 검사 서버는 `tests/support/mail.ts`의 로컬 SMTP(3125)로 받는다. 실제 업체 연결은 사용자 승인 사항.

## 명령
- 수정본 검수: `bash scripts/review.sh`(→ 127.0.0.1:3001, `.next-review`, 실행 중인 3000번·`.next`를 건드리지 않음) / `review.sh stop`. 실행 중 주소에 회귀: `E2E_BASE_URL=http://127.0.0.1:3001 npx playwright test`. “서버가 200을 준다 = 최신 빌드”로 가정하지 말고 BUILD_ID를 확인한다
- `bash scripts/setup.sh`(.env 생성·DB·마이그레이션·시드) / `start.sh [포트]` / `stop.sh` / `test.sh` (lint→typecheck→build→db→migrate-test→Playwright, E2E는 3100 포트, 빌드는 `.next-test`) / `db.sh up|down|status|migrate|migrate-test|seed-demo` / `admin.sh create`
- `bash scripts/test-browsers.sh`: Firefox·WebKit(먼저 `test.sh`로 빌드, 같은 환경변수) / `pilot.sh init|build|up|down|check`: 실증 컨테이너(`127.0.0.1:8443`) / `backup.sh keygen|create|nightly|restore-test|restore` / `monitor.sh` / `npx tsx scripts/load-test.ts 포트`(localhost 전용)
- E2E에서 의도한 네트워크 실패(음원 차단, 없는 주소)는 `expectFailure(/URL 패턴/)`으로 명시해야 통과한다.
- 화면 캡처: 서버 실행 후 `node scripts/capture-screens.mjs http://localhost:3000 docs/design/screenshots`

## 문서
검수 수정 `docs/audit/CLAUDE_FIX_REPORT.md`·`CLAUDE_REAUDIT_FIX_REPORT.md` · API `docs/API.md` · DB `docs/DATABASE.md` · 제품 `docs/PRODUCT_SPEC.md` · 디자인 `docs/DESIGN_SYSTEM.md` · 화면 `docs/STORYBOARD.md` · 흐름 `docs/USER_FLOW.md` · 권리 `docs/RIGHTS_POLICY.md` · 보안 `docs/SECURITY.md` · 스킬 `docs/SKILLS.md` · 결정 `docs/DECISIONS.md` · 진행 `docs/PROGRESS.md` · 설치 `docs/INSTALLATION.md` · 배포 준비 `docs/DEPLOYMENT.md` · 약관 초안 `docs/legal/` · 테스트 `docs/TEST_REPORT.md`

모든 보고는 한국어로 한다.
