# CLAUDE_FIX_REPORT — 독립 검수(CODEX_AUDIT) 수정 결과

작성: 2026-12-14 · 대상 지시서: `docs/audit/CLAUDE_FIX_PROMPT.md` · 원 검수: `docs/audit/CODEX_AUDIT.md`

> 후속(2026-12-14): 독립 재검수(`CODEX_REAUDIT.md`)의 R01(검수 주소가 수정 전 빌드)·R02(같은 마감일 단축 오판) 대응은 `CLAUDE_REAUDIT_FIX_REPORT.md`에 있다.

현재 단계: **Phase 1 시연 프론트엔드, 디자인 승인 대기.** DB·실제 인증·업로드 서버·알림 발송·결제·배포는 추가하지 않았다. 원 검수 보고서와 증거 PNG(`docs/audit/screenshots/`)는 수정하거나 덮어쓰지 않았다.

## 요약

| ID | 심각도 | 상태 | 한 줄 결과 |
|---|---|---|---|
| A01 | P1 | ✅ 수정 | 참여 링크가 `?challenge=ID`를 전달하고, 진입·제출 직전에 존재·곡·상태·마감 시각을 검사한다 |
| A02 | P1 | ✅ 수정 | 곡에 게시 상태(`moderationStatus`)를 권리 상태와 분리해 추가, 모든 공개 경로가 같은 `isPublic`을 쓴다 |
| A03 | P1 | ✅ 수정 | 빈·잘못된 날짜는 예외 없이 필드 오류와 포커스로 처리 |
| A04 | P1 | ✅ 수정 | 생성·수정·공개·제출이 같은 한국시간 마감 규칙을 쓰고, 기한 지난 open 챌린지는 참여 불가 |
| A05 | P1 | ✅ 수정 | 사용자 제출 커버는 형식 재검증 후 새 창 링크, fixture는 ‘시연 더미’로 구분 |
| A07 | P1 | ✅ 수정 | 원곡·MR을 전역 오디오 하나로 통합, 페이지 안 `<audio>` 제거 |
| A06 | P2 | ✅ 수정 (정책 변경, D-07 갱신) | 일시정지 후에도 재생하던 트랙 유지, 선택곡 재생은 ‘선택곡 듣기’로 분리 |
| A08 | P2 | ✅ 수정 | `/my/songs/[id]` 소유자 화면: 상태·사유·기록 확인, 권리 정보 보완 제출 |
| A09 | P2 | ✅ 수정 | 초안은 제목·설명·보상·마감, 모집 중은 설명·연장만. 화면과 상태 로직 모두 같은 규칙 |
| A10 | P2 | ✅ 수정 | 저장 범위·알림 미발송·테스트 톤·시각 출처를 실제 동작대로 표기 |
| A11 | P2 | ✅ 수정 | 플랫폼별 ‘영상 하나’ 경로·ID만 허용, 채널·프로필·재생목록·검색 거부 |
| A12 | P2 | ✅ 수정 | 탐색 행: 제목 우선(두 줄까지), 상태는 좁은 화면에서 둘째 줄 |
| A13 | P2 | ✅ 수정 (로컬 시연 기록) | 권리 처리마다 처리자·시각·이전/이후·사유 기록, 운영자·소유자 화면에서 조회 |
| A14 | P3 | ✅ 수정 | 짧은 원인 문구(잘림 없음) + 스크린리더용 전체 안내, 도크 높이 불변 |

서버가 필요한 후속 부분은 Phase 2 항목으로 넘겼다(아래 ‘다음 단계로 넘긴 것’, `docs/PROGRESS.md`).

## 검증 결과 (실제 실행)

| 검사 | 명령 | 결과 |
|---|---|---|
| 전체 | `bash scripts/test.sh` | **종료코드 0** — lint PASS, typecheck PASS, build PASS, Playwright **146 passed / 0 failed** (53.8s) |
| 반복 | `npx playwright test` 추가 2회 | 146 passed, 146 passed (플래키 없음) |
| 수정 전 재현 | 같은 회귀 테스트를 수정 전 빌드(실행 중이던 :3000)에 실행 | 29개 모두 실패 → `fix-screenshots/before-regression-run.txt` |

- 테스트 구성: unit 50 · mobile-390 65 · pc-1440 31. 새 회귀 테스트 `tests/e2e/audit-fixes.spec.ts`(24개), 탐색 가독성 5폭 테스트(`responsive.spec.ts`), 단위 테스트 24개 추가.
- ‘수정 전 실패’의 한계: 일부는 결함 자체가 아니라 수정 후에 추가한 `data-testid`가 옛 빌드에 없어서 실패했다(A12 등). 결함 자체의 수정 전 증거는 원 검수의 PNG와 관측값이다.
- E2E 이벤트 수집을 바꿨다(`tests/e2e/fixtures.ts`): `pageerror`·`console.error`·`requestfailed`·HTTP 4xx/5xx를 각각 모은다. `net::ERR_ABORTED`(이동·prefetch·음원 교체 취소)는 실패가 아닌 ‘취소’로 따로 기록한다. 의도한 실패(음원 차단, 없는 주소)는 테스트마다 URL 패턴으로만 허용한다. 예전처럼 리소스 오류 문구 전체를 정규식으로 무시하지 않는다.
- 날짜 경계 테스트는 `page.clock.setFixedTime`(2026-12-14 12:00 KST 등)과 단위 테스트의 고정 시각을 쓴다.
- 숨겨 보존된 이전 화면(Next.js Activity) 때문에 E2E 선택자는 `filter({ visible: true })`로 보이는 요소만 고른다. 오디오 검사는 문서 전체(숨은 화면 포함)의 `audio` 요소를 센다.
- 실행 중인 :3000 서버(수정 전 빌드, 0.0.0.0 바인딩)는 시작·종료·재시작하지 않았다. 검사 빌드는 `SINGIT_DIST_DIR=.next-test`로 따로 만들고, 증거 캡처는 127.0.0.1:3200에 임시 서버를 띄웠다가 그 프로세스 그룹만 종료했다.

## 항목별 상세

### A01 챌린지 진입 맥락 (P1)
- **수정:** 참여 링크 2곳이 `/songs/{곡}/sing?challenge={ID}`로 이동. `SingView`가 `useSearchParams`로 읽고, `checkChallengeEntry`로 존재·초안 여부·곡 일치·취소·마감·**마감 시각**을 검사한다. 유효하면 그 챌린지를 기본 선택한다. 무효면 거부 사유를 보여 주고 ‘참여 여부를 골라 주세요’ 상태로 둔다. 사용자가 고르지 않으면 제출되지 않는다(조용히 일반 커버로 저장하지 않음). 제출 직전에 최신 스토어와 현재 시각으로 다시 검사한다. 일반 진입은 기본값이 ‘챌린지 없이 등록’이다. 숨겨 보존된 화면에서 진입 링크가 바뀌어도 기본값이 새 링크를 따르도록, 사용자 선택은 진입 ID와 함께 저장한다.
- **소스:** `src/lib/domain.ts`(`checkChallengeEntry`, `isAcceptingEntries`), `src/components/pages/SingView.tsx`, `src/components/pages/ChallengeViews.tsx`(`joinHref`)
- **검증:** ch1 ‘이 챌린지에 참여하기’ → 새로고침 → 기본값 제출 → 저장 커버 `challengeId=ch1`, 참여작 4→5. ch2 공개 → ‘첫 참여작 올리기’ → 참여작 1. 일반 진입은 `challengeId` 없음. ch5(다른 곡/취소)·ch4(마감)·없는 ID는 거부하고, 명시적으로 ‘챌린지 없이’를 골라야만 등록된다.
- **증거:** `fix-screenshots/A01-challenge-context-kept-390x844.png`, `A01-challenge-joined-390x844.png`, `A01-wrong-challenge-blocked-390x844.png`

### A02 곡 게시중단 실제 반영 (P1)
- **수정:** `Song.moderationStatus: "active" | "taken-down"`를 권리 상태와 별도로 추가했다. `isPublic = 권리 확인됨 && 게시중단 아님`. 신고 대상이 곡이면 ‘게시중단’이 이 값을 바꾼다. 홈·탐색·프로필·상세·참여·번호 입력이 모두 `isPublic`을 쓰고, 상세·참여는 `hiddenReason`으로 사유를 보여 준다. 재생 중인 곡이 내려가면 전역 오디오가 즉시 멈추고 ‘지금은 들을 수 없는 곡이에요’를 표시한다. 다시 눌러도 재생하지 않는다. 선택곡이었다면 공개 곡으로 옮기고(`safeSelected`, 새로고침 복원 시에도 적용), 예약 목록에는 ‘들을 수 없어요’ 안내만 남기고 선택 버튼을 없앤다. 커버 신고 ‘기각’은 ‘검토 중’ 커버만 되돌려, 이미 게시중단된 커버를 다시 노출하지 않는다.
- **소스:** `src/lib/types.ts`, `src/lib/domain.ts`(`isPublic`, `hiddenReason`), `src/lib/store.ts`(`safeSelected`), `src/lib/audio.ts`(구독), `src/components/pages/ProofAdminViews.tsx`(`act`), `QueueSheet.tsx`, `AccountViews.tsx`
- **검증:** s1002 신고 → 게시중단 → 검색 0건, 상세·참여 차단, 새로고침 후 동일, 프로필·홈 목록 제외, 저장 상태 `rightsStatus=confirmed, moderationStatus=taken-down`. 같은 문서에서 재생 중 게시중단 → `audio.paused=true`, 재시도해도 정지, 선택곡 s1005로 이동, 예약 안내 표시.
- **증거:** `A02-song-takedown-search-390x844.png`, `A02-song-takedown-hidden-390x844.png`

### A03/A04 마감일 검증, 기한 지난 참여 차단 (P1)
- **수정:** 규칙을 ‘고른 날짜의 한국시간 23:59:59 = 마감 시각, UTC ISO로 저장’으로 정의했다(`kstDateToDeadline`, `deadlineToKstDate`, `formatKstDateTime`). 날짜 표시는 한국시간 기준이다. 빈 값·형식 오류·없는 날짜(2027-02-30)는 `toISOString()` 전에 오류를 돌려준다. 수정은 `applyChallengeEdit` 한 곳에서 검사한다(과거 날짜 거부, 모집 중 단축 거부). `transitionChallenge`는 마감이 지난 챌린지의 공개를 거부한다. 참여 가능 여부는 상태 문자열이 아니라 `isAcceptingEntries`(open이고 마감 전)로 판단해 목록·상세·참여 화면·제출에 같이 쓴다. 기한 지난 open 챌린지에는 ‘기한 지남, 참여 불가’를 표시한다. 렌더 중 시각은 `useNow`(30초 갱신), 제출·전이 같은 결정은 이벤트 시점의 시각으로 다시 검사한다.
- **소스:** `src/lib/domain.ts`, `src/lib/useNow.ts`, `src/components/pages/ChallengeViews.tsx`, `SingView.tsx`, `SongDetailView.tsx`
- **검증:** ch2 날짜 비우고 저장 → ‘마감일을 고르세요.’, 입력에 포커스, pageerror 0. 2020-01-01 → 거부, 저장값 불변. 2027-03-01 시점에 ch2 공개 → 거부. ch1 단축 거부, 연장 허용(2027.02.10 23:59 표시). 2027-02-01 00:00:01 KST에 ch1 → 참여 버튼 없음, 참여 화면 거부. 23:58에 연 화면에서 00:00:30에 제출 → 재검사로 거부, 저장 없음. 단위: 마감 정각은 허용, 1ms 뒤 거부.
- **증거:** `A03-empty-deadline-error-390x844.png`, `A04-past-deadline-closed-390x844.png`

### A05 제출 영상 확인 동선 (P1)
- **수정:** `Cover.source: "fixture" | "user"`. fixture는 ‘시연 더미’ 표시만 하고 링크를 만들지 않는다. 사용자 제출 커버는 렌더 직전에 `validateSnsUrl`로 다시 검증한 표준 주소만 `<a target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">`로 연다. 저장소가 조작되어 `javascript:` 같은 값이 들어와도 링크가 되지 않는다. 접근성 이름은 ‘○○님의 커버 영상 열기, YouTube 새 창’이다. 곡 상세와 챌린지 참여작(선정 화면 포함) 모두 같은 컴포넌트를 쓰고, 외부 이동·미검증 안내를 붙였다. 영상 서버·인코딩·자동 SNS 조회는 추가하지 않았다.
- **소스:** `src/components/CoverVideoLink.tsx`, `SongDetailView.tsx`, `ChallengeViews.tsx`, `src/lib/demo/fixtures.ts`
- **검증:** 등록 커버 링크 href=`https://www.youtube.com/watch?v=AuditVideo1`(추적 파라미터 제거), target·rel 확인, 키보드 포커스 + Enter → 새 창 URL 일치(외부 접속은 테스트에서 가짜 응답으로 차단). fixture는 더미, 링크 0개. 챌린지 참여작 목록에도 링크 존재. 외부 영상의 실재·권리는 검증하지 않았다.
- **증거:** `A05-cover-video-link-390x844.png`

### A07 원곡/MR 전역 오디오 일원화 (P1)
- **수정:** 곡 상세의 `<audio controls>`를 없애고 ‘MR 재생’ 버튼으로 바꿨다. 전역 플레이어 상태에 `mode: "original" | "mr"`를 추가했다. `playTrack(곡, 모드)`는 다른 트랙을 시작하기 전에 이전 소스를 멈춘다. 같은 트랙인지는 URL이 아니라 곡·모드로 판단하므로, fixture처럼 원곡·MR 주소가 같아도 모드가 섞이지 않는다. 전역 audio 요소는 React 트리 밖 `document.body`에 붙여(`data-singit-player="global"`), Next.js가 이전 페이지를 숨겨 보존해도 페이지 안에 재생 요소가 남지 않는다. 하단 플레이어에 `MR` 배지와 곡명을 보여 주고 일시정지·재시도를 한다.
- **소스:** `src/lib/audio.ts`, `src/lib/store.ts`, `src/components/Dock.tsx`, `SongDetailView.tsx`
- **검증:** s1005 MR → 탐색으로 내부 이동 → 문서 전체 audio 1개(전역, 재생 중, readyState≥2), 하단 `MR` 표시, 하단에서 일시정지 → paused. 상세로 돌아와 원곡 재생 → MR 배지 사라짐, 재생 중 audio 1개, 원곡은 처음부터(currentTime<3). 증거 캡처에서도 탐색 이동 후 audio 요소 수 1을 기록했다.
- **증거:** `A07-mr-global-player-390x844.png`

### A06 일시정지 후 원래 곡 이어듣기 (P2, 정책 변경)
- **변경 이유:** 기존 D-07 ‘멈춘 상태면 플레이어가 선택곡을 따라감’은 의도한 정책이었지만, 검수가 지적한 대로 일시정지 직후 이어듣기 대상이 바뀌어 사용자의 기대와 어긋났다. 구현 실수가 아니라 **정책 변경**이다(D-07 갱신).
- **수정:** 한 번 재생을 시작한 트랙은 일시정지·오류에서도 하단에 유지한다. 선택곡과 다르면 첫 줄에 ‘재생 중/멈춤’을 표시하고, 둘째 줄에 ‘선택곡 듣기: {곡명}’ 버튼을 둔다. 아무것도 재생하지 않았다면 이전처럼 선택곡을 보여 준다.
- **소스:** `src/components/Dock.tsx`
- **검증:** 1005 재생 → 1007 선택 → 일시정지 → 하단 ‘엄마의 라디오 이어듣기’ → 같은 src(tone-1005), currentTime이 정지 시점 이상에서 재개. ‘선택곡 듣기’를 눌렀을 때만 tone-1007 재생, audio 요소 1개.
- **증거:** `A06-pause-keeps-track-390x844.png`

### A08 내 비공개곡 확인·보완 (P2)
- **수정:** 소유자 전용 `/my/songs/[id]`를 추가했다. 이 화면에서 공개 상태(확인 대기/보완 요청/게시중단/공개 중), 사유, 등록한 권리 정보, 권리 처리 기록, 등록 기록을 본다. 확인 대기·보완 요청 상태면 ‘권리 정보 보완하기’로 도구·플랜·진술과 보완 내용을 제출한다(필수값 검사, 다시 확인 대기로). 다른 계정의 곡은 ‘없음’으로 처리하고, 공개 목록에는 노출하지 않는다. MY 목록의 비공개곡 링크가 자기 자신(`/my`)이던 문제를 고쳤고, pending/rejected/taken-down 문구를 구분했다. 등록 완료 화면은 ‘내 곡 상태 보기’로 바로 이어지고, 비로그인이면 그 자리에서 ‘시연 계정으로 계속하기’를 누른다. 등록 화면에 ‘로그인하지 않아도 시연 계정(하늘수) 이름으로 등록’된다고 적었다.
- **소스:** `src/app/my/songs/[id]/page.tsx`, `src/components/pages/AccountViews.tsx`(`MySongView`), `UploadView.tsx`, `src/lib/store.ts`(`resubmitRights`)
- **검증:** 운영자 보완 요청 → 로그인 → MY ‘보완 요청을 받아 비공개예요’ → `/my/songs/s1012` 사유 표시 → 보완 내용 누락 오류 → 보완 제출 → ‘권리 확인 대기’, 새로고침 후 기록 유지, 공개 검색에는 계속 없음. 신규 등록 → 내 곡 상태 보기 → 시연 계정 계속 → 확인 대기 → 운영자 확인 → ‘공개 중’, 공개 상세 표시.
- **증거:** `A08-my-private-song-rejected-390x844.png`, `A10-upload-success-390x844.png`

### A09 챌린지 초안 필드 수정 (P2)
- **수정:** 수정 폼을 `editableFields`로 구성한다. 초안은 제목·설명·보상 제안·마감일, 모집 중은 설명과 마감일(연장만, `min` 속성 + 안내)이다. 화면이 보내지 않은 필드도 `applyChallengeEdit`이 허용 목록으로 다시 막는다(모집 중 제목·보상 변경 시 오류).
- **소스:** `src/lib/domain.ts`, `src/components/pages/ChallengeViews.tsx`
- **검증:** ch2 제목·보상 수정 → 새로고침 후 유지. ch1(모집 중) 수정 폼에 제목·보상 필드 없음. 단위 테스트로 모집 중 제목·보상 변경과 마감 단축 거부.
- **증거:** `A09-draft-edit-fields-390x844.png`

### A10 데모 설명의 사실성 (P2)
- **수정:** 문구를 실제 동작에 맞췄다.
  - 헤더 DEMO 툴팁: ‘이 브라우저에만 저장, 서버로 보내지 않음, 알림 실제 발송 없음’.
  - 커버 등록 완료: ‘실제 알림을 보내지 않아요’, 참여한 챌린지명 또는 ‘챌린지 없이’를 표시.
  - 신고 완료, 챌린지 취소 확인, 알림 화면: 실제 발송이 없음을 표시.
  - 곡 상세 재생 버튼 아래: 테스트 톤(사인파) 안내. 하단 플레이어 재생 중: ‘시연용 테스트 톤이 재생돼요’.
  - ‘서버 등록시각’ 표기 삭제. 시각마다 ‘시연 데이터 고정값’ 또는 ‘이 브라우저 시각’을 표시한다(`integrity.clock`). TEST 증명서도 같다.
  - 등록 완료: 파일은 서버에 올리지 않았고 해시는 브라우저에서 계산했다고 표시.
  - 운영자 화면: ‘감사 로그에 남아요’를 ‘이 브라우저의 시연 기록, 서버 감사 로그는 Phase 2’로 바꿈.
  - 알림 기능은 새로 연결하지 않았다.
- **검증:** 툴팁·테스트 톤·시각 출처·알림 미발송 문구를 E2E로 확인, ‘서버 등록시각’ 0건.
- **증거:** `A10-cover-success-notice-390x844.png`, `A10-upload-success-390x844.png`

### A11 SNS 단일 영상 경로 검증 (P2)
- **수정:** 호스트·HTTPS 검사 뒤 플랫폼별 형식만 허용하고 표준 주소로 바꾼다(추적 파라미터 제거, 중복 판정도 표준 주소 기준).
  - 허용 형식: YouTube `watch?v=`·`youtu.be/`·`shorts/`(ID 11자), Instagram `reel/reels/p/tv`, TikTok `@사용자/video/숫자`·`vm.tiktok.com/코드`.
  - 거부: 채널(`@이름`, `/channel/`), 프로필, 재생목록, 검색.
  - 형식 확인일 뿐 영상의 실재·권리는 확인하지 않는다고 입력 안내에 적었다. 서버 네트워크 요청은 추가하지 않았다.
  - fixture 더미 주소도 형식에 맞췄다.
- **소스:** `src/lib/domain.ts`(`singleVideoUrl`), `SingView.tsx`
- **검증:** 단위 테스트 양성 9개·음성 18개(검수 재현값 `https://www.youtube.com/@AuditChannel` 포함), E2E로 채널 주소 거부, 저장 없음.
- **증거:** `A11-channel-url-rejected-390x844.png`

### A12 모바일 탐색 행 정보 위계 (P2)
- **수정:**
  - 360~639px: 제목이 폭을 먼저 쓰고(`line-clamp-2`, `break-keep`) 상태는 둘째 줄로 내렸다.
  - 640px 이상: 상태를 오른쪽 열로 두되 최대 폭을 45%로 제한했다.
  - 번호 열은 56px로 줄였다. 파란 목록 정체성은 유지했다.
- **소스:** `src/components/pages/ExploreView.tsx`
- **검증:**
  - 360/390/430/768/1440 각각에서 1001·1003·1004 제목의 세로·가로 잘림이 없고, 번호·제목·상태가 겹치지 않는다(E2E 10개, 두 프로젝트).
  - 긴 사용자 제목(공개 승인 후)도 행 밖으로 넘치지 않는다.
- **증거:** `A12-explore-360x800.png`, `-390x844`, `-430x932`, `-768x1024`, `-1440x900`

### A13 권리 처리 이력 (P2)
- **수정:** `Song.rightsLog`(처리자·시각·이전/이후 상태·사유)를 추가했다.
  - 운영자의 ‘확인, 공개’·‘공개 보류, 보완 요청’은 `reviewRights`로 상태와 기록을 함께 바꾼다. 보완 요청은 사유가 필수다.
  - 소유자 보완 제출도 기록한다.
  - 운영자 화면 ‘최근 권리 처리 기록’과 소유자 화면 ‘권리 처리 기록’에서 다시 볼 수 있다.
  - localStorage에 저장되어 새로고침 후에도 유지된다. 서버 감사 로그가 구현된 것처럼 표현하지 않는다.
- **소스:** `src/lib/types.ts`, `src/lib/store.ts`, `ProofAdminViews.tsx`, `AccountViews.tsx`
- **검증:**
  - 사유 없이 보완 요청하면 오류가 난다.
  - pending→rejected와 pending→confirmed(신규 등록곡) 기록이 새로고침 후에도 조회된다.
- **증거:** `A13-rights-history-390x844.png`

### A14 플레이어 오류 문구 (P3)
- **수정:**
  - 오류를 짧은 원인(`error`, 미니 플레이어 한 줄)과 원인+해결 방법 전체(`errorDetail`)로 나눴다.
  - 전체 문장은 aria-live 영역과 곡 상세 오류 상자에 표시한다.
  - 고정 말줄임(`truncate`) 대신 두 줄 허용(`line-clamp-2`)으로 바꿨다. 플레이어 높이는 그대로다.
- **소스:** `src/lib/audio.ts`(`MSG`), `src/components/Dock.tsx`
- **검증:**
  - 360×800에서 음원 요청을 차단하면 ‘음원을 불러오지 못했어요’가 잘리지 않는다(scroll 크기 ≤ client 크기).
  - 스크린리더용 안내에는 ‘네트워크 연결을 확인하고 다시 시도’가 들어 있다.
  - 도크 top 위치 변화가 없다.
  - 차단을 풀고 다시 시도하면 재생에 성공한다.
- **증거:** `A14-audio-error-360x800.png`

## 화면 재검수
- 5개 viewport × 13개 화면: `docs/audit/fix-screenshots/viewports/` 65장(`{경로}-{m360|m390|m430|t768|pc1440}.png`, 홈 외 전체 페이지). 캡처 중 콘솔 오류 없음.
  - 360 캡처 높이를 검수와 같은 800으로 맞췄다(기존 780).
- **홈 변경 여부:** 재생 전 기본 상태의 홈은 390/430/768/1440에서 기존 캡처(`docs/design/screenshots/home-*.png`)와 픽셀 단위로 같다(차이 없음). 360은 캡처 높이 변경으로 직접 비교하지 않았다.
  - 홈에서 달라지는 것은 하단 플레이어뿐이다: 재생을 시작한 뒤의 ‘멈춤/선택곡 듣기’, ‘테스트 톤’ 한 줄, `MR` 배지. 승인 대상이다.
- 시나리오 증거 22장: `docs/audit/fix-screenshots/A*.png`(`scripts/capture-audit-fixes.mjs`로 재생성 가능).

## 미검증
- 실제 iOS/Android 기기, Safari/WebKit, Firefox, 실제 가상 키보드와 safe-area, 백그라운드 재생, 음질(청취)은 확인하지 않았다. Chromium 에뮬레이션만 확인했다.
- 외부 SNS 영상의 실재·권리는 확인하지 않았다(새 창 URL 연결까지만).
- 스크린리더 실사용, 자동 접근성 엔진(axe)은 확인하지 않았다(Phase 3).
- 여러 브라우저·기기 간 데이터 공유는 확인하지 않았다(설계상 localStorage 단일 브라우저).

## 다음 단계로 넘긴 것 (Phase 2, 승인 후 필수)
이번 지시 중 서버가 있어야 완성되는 부분이다. `docs/PROGRESS.md` ‘Phase 2 필수 이행: 검수 후속’에 같은 목록을 넣었다.
1. A01·A04: 커버 제출 API가 `challengeId`의 존재·곡·상태·마감을 서버 시각으로 재검증(클라이언트 값 불신).
2. A04: 마감 시각 도달 시 open→closed 자동 전이(스케줄러 또는 조회 시 계산), 서버 시각 기준.
3. A02: 서버 응답에서 게시중단·비공개 곡 제외(목록·상세·재생 URL 발급 모두 404/403), 게시중단 이의(소명) 절차.
4. A08: `/my/songs/[id]` 소유자 확인을 세션 기준 서버 검증으로(IDOR 방지). 시연의 ‘시연 계정으로 계속’ 제거.
5. A10: 등록시각을 서버 UTC로 기록(`integrity.clock: "server"`), 알림 생성·발송 구현 여부 결정.
6. A11: 같은 `validateSnsUrl` 규칙을 서버에서 재검증, 서버는 그 URL로 요청하지 않음(SSRF).
7. A13: 권리 처리·신고 처리를 append-only 서버 감사 로그로(처리자는 인증된 운영자 ID, 삭제 API 없음), 운영자 RBAC.
8. A05: 실제 링크에 `rel="ugc"` 추가 검토, CSP 헤더.
