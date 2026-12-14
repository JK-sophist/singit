# SINGIT 독립 제품 검수 보고서

검수일: 2026-12-14 (KST) · 대상: http://127.0.0.1:3000 · 검수자: Codex

## 1. 판정

**Phase 1 제품 검수: 수정 후 재검수. 홈의 디자인 정체성은 양호하나, 핵심 사용자 동선의 완료 승인에는 부족하다.** 실제 서비스 출시 승인을 의미하는 검수가 아니다. 챌린지 참여 연결, 게시중단 반영, 마감일 검증, 제출 영상 확인, MR 제어 문제를 우선 해결해야 한다.

- 발견 사항: **P1 6건, P2 7건, P3 1건**. 확인한 범위에서 P0는 발견하지 않았다.
- 홈은 원본의 실버 외관·검정 프레임·갈색 선택곡·파란 목록·노란 강조·빨간 CTA를 충실히 유지한다. PC도 가사/선곡 2열로 확장했다.
- 요청한 5개 해상도 × 13개 화면에서 문서 가로 넘침을 발견하지 않았다. 다만 텍스트가 생략되는 문제는 별개다(A12).
- 일반 원곡 재생은 내부 페이지 이동 중 유지된다. MR은 별도 오디오로 관리되어 숨겨진 화면에서 계속 재생되고 원곡과 겹친다(A07).
- 실제 인증·DB·서버 업로드가 없는 것은 현재 승인 게이트에 맞는 제한이다. 이를 Phase 1 구현 결함으로 계산하지 않았다.

## 2. 평가 점수

평가 기준은 요구사항의 **Phase 1 시연 제품 완성도**다. 각 점수는 아래 4개 하위 기준(각 25점)의 합이며, 자동 테스트 통과율이나 시장 성공 확률이 아니다. 실제 운영 준비도는 별도 미검증이다.

| 영역 | 점수 / 100 | 하위 점수와 근거 |
|---|---:|---|
| 디자인 | **87** | 원본 색상·구조 24, 선곡기 정체성 24, 서체·정보 위계 20, 반응형 시각 마감 19. 홈은 강점. 탐색 곡명이 짧게 잘리고 오류 안내가 생략된다. |
| UX | **66** | 메뉴·검색 발견성 21, 선곡·예약·재생 제어 16, 참여·등록 동선 13, 안내·복구 16. 메뉴는 연결되나 챌린지 맥락 소실, 비공개곡 자기 링크, 일시정지 후 곡 변경이 혼란을 만든다. |
| 기능 | **60** | 탐색·큐·원곡 21, 등록·커버 15, 챌린지 11, 운영·MY·증명 13. 로컬 상태 갱신은 동작하지만 참여 연결·영상 열기·게시중단·기한 검증이 불완전하다. |
| 안정성 | **67** | 일반 탐색·렌더링 23, 오디오 상태 일관성 13, 폼·예외 처리 14, 상태·운영 기록 일관성 17. 일반 탐색은 안정적이나 빈 날짜 예외와 숨은 MR 재생을 재현했다. |
| 사업 적합성 | **55** | 제품 차별성·첫 커버 발견 22, 창작자→가창자→검토 연결 11, 참여·운영 신뢰 10, 실증 안내·데모 정직성 12. 무료 모집·보상 직접 제공 정책은 적합하나 제출물을 확인하고 선정하는 핵심 가치 흐름이 끊긴다. |

단순 평균은 **67/100**이다. 사용자 모집률·커버 전환율·2,900원 구매 의향·시장 수요는 조사하지 않았으며 점수로 입증되지 않는다.

## 3. 검수 환경과 범위

- 실제 프로젝트 루트: `/home/huhjk/inven/project/singit`. 사용자 작업 폴더인 `codex/`는 비어 있었으므로 상위 프로젝트의 `specs/MASTER_V1.0.md`, `docs/reference/home-reference.webp`, `docs/PROGRESS.md`, `docs/DECISIONS.md`와 소스를 읽었다. 결과도 실제 프로젝트의 `docs/audit/`에 저장했다.
- Playwright 1.66.0과 Chromium은 이미 설치되어 있어 설치하지 않았다. 실행 도구 Node.js v22.22.3. 브라우저 버전은 아래 증거 요약에 기록한다.
- 실행 중인 서버에 직접 접속했다. 서버 시작·종료·재시작, build/lint/typecheck, 기존 테스트의 webServer 설정 실행은 하지 않았다. 기존의 ‘88개 테스트 통과’는 독립적으로 재실행한 결과로 인용하지 않는다.
- 별도 임시 Playwright 스크립트로 실제 클릭·입력·파일 선택·내부 이동·재생을 수행했다. 사용자 브라우저와 분리된 새 context의 localStorage만 변경했다. 실제 외부 SNS 게시, 타인에게 알림 발송, 서버 데이터 생성은 하지 않았다.
- 기본 캡처는 CSS viewport, deviceScaleFactor 1 기준이다. 360×800 터치/모바일 에뮬레이션도 별도 수행했다. **실물 iOS/Android 키보드, Safari/WebKit, Firefox, 실제 safe-area는 미검증**이다.
- 네트워크 실패 및 로딩 상태는 별도 요청 차단/지연 실험으로 확인했다. 해당 실패는 정상 서비스의 자연 발생 오류와 구분한다.
- 서비스 소스·설정·의존성은 수정하지 않았다. 프로젝트에 추가한 것은 본 보고서, 수정 지시서, PNG 캡처뿐이다. 임시 실행 스크립트와 원시 기록은 `/tmp/`에 두었다.

## 4. 원본 디자인 및 반응형 검수

원본은 318×685 WEBP다. 원본과 실제 캡처를 직접 열어 시각 비교하고, Pillow로 주요 픽셀 색을 독립 확인했다. 서로 다른 크기의 화면이므로 픽셀 단위 완전 일치율을 주장하지 않는다.

| 항목 | 원본 / 현재 확인 | 판정 |
|---|---|---|
| 목록 배경 | 두 이미지에서 `#0b2e8b` 확인 | 일치 |
| 선택곡 배경 | 두 이미지에서 `#7a3b00` 확인 | 일치 |
| 프레임·도크 | 두 이미지에서 `#16171b` 확인 | 일치 |
| 실버 외관 | 두 이미지에서 `#c7cdd4` 확인 | 일치 |
| 정보 구조 | 1005 엄마의 라디오·달무리·112·목소리5, 초기 첫 커버 대기 1007/1008/1009 | 일치 |
| 하단 조작 | 번호 입력·예약 N곡·이 곡 부르기, 검정 플레이어·5개 메뉴 | 일치 |
| 제외 대상 | 흰색 헤드셋 오버레이 없음 | 요구 충족 |
| 글꼴 | 본문과 숫자용 레트로 서체 분리. 번호의 Galmuri는 원본보다 굵고 픽셀 느낌이 강함 | 원본의 저해상도를 그대로 재현한 것은 아님. D-03의 승인 대상 |
| 원본 대비 추가 | DEMO, 곡 정보 링크, 목록 개수, 선택 표시 | 실용적 추가. D-14에 따라 사용자 디자인 승인 필요 |
| PC | 좌측 선택곡/가사, 우측 목록, 통합 하단 도크 | 모바일 단순 확대가 아닌 확장 |
| 서브 화면 | 갈색 제목·파란 목록·실버 배경·검정 테두리 반복 | 일관적. 폼은 흰색 판으로 가독성 확보 |

**시각적 완성도 판단:** 홈은 시연 가능한 수준이고 일반적인 음악 스트리밍 카드 화면으로 변질되지 않았다. 전체 제품의 상용 수준 승인은 보류한다. 모바일 탐색에서는 곡명보다 긴 모집 상태가 공간을 우선 차지하고, 오류 안내는 말줄임 처리되어 읽기 어렵다. 홈을 새로 디자인하기보다는 이러한 국소 문제를 수정하는 편이 적절하다.

| viewport | 홈·12개 서브 화면 가로 넘침 | 등록/커버/챌린지 생성 제출 버튼 | 시각 메모 |
|---|---|---|---|
| 360×800 | 없음 | 스크롤 후 모두 도크 위 접근 가능 | 탐색 곡명 생략이 가장 심함 |
| 390×844 | 없음 | 동일 | 원본과 유사한 모바일 선곡기 비례 |
| 430×932 | 없음 | 동일 | 목록 여유 공간 증가 |
| 768×1024 | 없음 | 동일 | 중앙 정렬 선곡기, 목록 공간 큼 |
| 1440×900 | 없음 | 동일 | 홈 2열 확장, 서브 화면 가독성 유지 |

전체 페이지 캡처는 캡처 시점의 fixed/sticky 헤더·도크가 긴 이미지 중간에 표시될 수 있다. 이를 영구적인 콘텐츠 가림으로 판정하지 않았다. 실제 도크 가림 여부는 스크롤 후 버튼의 bounding rectangle로 별도 확인했다. 키보드 대응은 터치 에뮬레이션에서 입력 포커스 시 도크 숨김을 확인했으나 실제 가상 키보드의 높이 변화는 미검증이다.

## 5. 실제 사용자 동선 결과

| 동선/기능 | 직접 확인한 결과 | 제한/관련 문제 |
|---|---|---|
| 하단 전체 메뉴 | 홈·탐색·등록·챌린지·MY 클릭 이동 정상 | 메뉴가 존재한다는 것과 내부 흐름 완료는 별도 |
| 상단 메뉴 | 검색·알림·로그인 이동 정상 | 알림 링크의 접근성 이름에 읽지 않은 알림 수가 포함됨 |
| 선곡 | 목록 선택 시 상단 정보 갱신, 오디오 생성/자동재생 없음 | 정상 |
| 필터 | 전체·모집·첫 커버 대기 및 모든 장르 클릭, 힙합 빈 상태 확인 | 정상 |
| 번호 입력 | 9999 없음 안내, 1005 선택, Esc 닫기·원래 버튼으로 포커스 복귀 | 정상. Tab 순회 중 페이지의 배경 버튼으로 이동하지 않음 |
| 예약 | 추가·중복 토글·큐 확인·선택·삭제·새로고침 복원 | 정상, 일정/결제 아님 안내 |
| 검색 | 번호1005·창작자 달무리·없는 문자열·상태closed·트로트 필터 | 정상, 제목 표시 A12 |
| 원곡 재생 | HTMLAudioElement readyState=4, 시간 증가, 탐색 이동 후 같은 src 재생 유지 | 실제 스피커 청취 품질은 미검증. A06 |
| 오디오 복구 | 지연 중 로딩 표시, 의도적 요청 실패 후 안내 및 재시도 성공 | 오류 문장 A14. 미리듣기 없는 곡도 별도 안내 확인 |
| MR | 브라우저 기본 재생 버튼으로 재생됨 | 숨겨진 MR 지속·원곡 동시 재생 A07 |
| 곡 상세·프로필 | 가사·권리·원곡/MR·창작자 프로필 연결 확인 | 커버 영상 열기 A05 |
| 커버 제출 | HTTP/허용 외 호스트/동의 누락 거부, 유효 형식 URL 제출, 중복 URL 거부 | 채널 URL 허용 A11 |
| 첫 커버 효과 | 1007 목소리0→1, 첫 커버 대기 목록에서 제거, reload 후 유지 | 외부 영상의 실재·권리는 미검증 |
| 모집 마감 | 1006 커버 등록 버튼 없음, 다른 곡 찾기 제공 | 일반곡과 챌린지 상태는 별도 |
| 곡 등록 | 위장 mp3 거부, 30MB 초과 거부, 실제 테스트 mp3 해시/중복 경고, 필수값 검증, 등록 성공 | 실제 서버 업로드 아님. 파일 보관/재생 없는 Phase1 제한 |
| 권리 입력 | AI 필수 항목, 자작곡 전환 시 AI 입력 제거, 이용허락 곡의 메모 필수 확인 | 등록 후 MY 동선 A08 |
| 챌린지 | 생성→초안→공개, 연장 수정, 단축 거부, 취소 확인/되돌아가기, 마감→선정, 미선택 거부 | A01/A03/A04/A09 |
| MY | 시연 로그인·로그아웃, 등록곡·참여작·예약·증명 탭, 초기화 취소/실행 | 비공개곡 상세/보완 A08 |
| 알림 | 목록·연결·읽음 처리, 헤더 미확인 표시 해제 | 이벤트별 실제 생성/발송은 없음 |
| 크레딧 복사 | clipboard 권한 허용 context에서 실제 텍스트 복사 확인 | 권한 거절 시 사용자 피드백은 미검증 |
| 신고·관리 | 사유 누락 거부, 신고 접수, 커버 게시중단 로그 표시 | 곡 게시중단 A02, 권리 처리 A13 |
| 증명 | TEST 워터마크/법적 등록 아님/외부 타임스탬프 없음, 결제 비활성 | 정상적인 제한. 실제 발급·결제 미구현 |
| 오류 경로 | 없는 곡·프로필·챌린지·페이지의 안내 화면 | 일반 없는 URL은 HTTP404 확인 |

## 6. 발견된 문제

심각도: P0=즉시 서비스 중단 수준, P1=핵심 동선 실패/중대한 상태 오류로 승인 전 수정, P2=실증 품질·사용성에 영향을 주는 수정 항목, P3=국소 표현 개선. 이 분류는 시연 제품 기준이며 서버 보안 취약점 등급이 아니다.

### A01 — P1 — 챌린지 참여 버튼이 챌린지 선택을 전달하지 않음

- **재현:** `/challenges/ch1` → ‘이 챌린지에 참여하기’ → SNS URL과 동의 입력 → 드롭다운을 건드리지 않고 커버 등록.
- **실제:** 참여 선택이 ‘챌린지 없이 등록’이다. 저장된 커버에는 `songId=s1005`가 있으나 `challengeId`가 없다. 사용자가 신청한 챌린지 참여작에 포함되지 않는다. ‘첫 참여작 올리기’도 같은 경로 구조다.
- **개선:** 진입 링크에 challengeId를 전달하고 해당 곡·접수 상태를 검증해 초기 선택한다. 제출 직전에도 재검증하고, 만료·취소됐다면 사용자가 이해할 수 있게 안내한다. 일반 커버의 선택적 챌린지 정책은 유지한다.
- **소스:** `src/components/pages/ChallengeViews.tsx:192`, `:298`; `src/components/pages/SingView.tsx:19`, `:95`, `:184`.
- **증거:** [참여 연결 화면](screenshots/challenge-context-lost-390x844.png).

### A02 — P1 — 곡 게시중단이 표시만 바꾸고 실제 곡을 숨기지 않음

- **재현:** `/songs/s1002` → ‘이 곡 신고하기’ → 스팸 접수 → `/admin`의 해당 신고 ‘게시중단’ → `/explore?q=네온` → 상세.
- **실제:** 신고는 ‘게시중단 결정’으로 남으나 검색 결과에 1002가 계속 존재하고 상세도 ‘네온 산책’을 정상 표시한다. `act()`는 cover 대상만 상태를 바꾼다.
- **개선:** 곡 게시 상태를 권리 상태와 구분해 처리하고, 홈·탐색·프로필·상세·참여·재생 접근에서 일관되게 반영한다. 현재 재생/예약에 남은 항목도 일관된 안내가 필요하다.
- **소스:** `src/components/pages/ProofAdminViews.tsx:110`, `:113`; `src/lib/domain.ts:30`의 `isPublic`.
- **증거:** [처리 상태](screenshots/song-takedown-status-390x844.png), [여전히 검색됨](screenshots/song-takedown-still-public-390x844.png).

### A03 — P1 — 챌린지 마감일을 비우고 저장하면 처리되지 않은 예외

- **재현:** `/challenges/ch2` → ‘수정’ → 마감일 비우기 → ‘저장’.
- **실제:** Playwright `pageerror`: **`Invalid time value`**. 필수 날짜 오류 안내 없이 편집 화면에 남는다. 페이지 전체가 반드시 종료되는 것은 아니지만 저장이 실패한다.
- **개선:** 문자열 존재·유효 날짜·허용 기한을 확인한 뒤 ISO 변환한다. 필드 오류와 포커스를 제공하고 예외를 사용자 복구 가능한 상태로 처리한다.
- **소스:** `src/components/pages/ChallengeViews.tsx:159`, `:169`.
- **증거:** [빈 날짜 저장 화면](screenshots/challenge-empty-deadline-390x844.png), 아래 콘솔 기록 요약.

### A04 — P1 — 지난 마감일로 공개하고 새 참여작을 받을 수 있음

- **재현:** `/challenges/ch2` → 수정 → 마감일 `2020-01-01` → 저장 → ‘공개하고 참여 받기’ → 참여 페이지에서 이 챌린지를 선택하고 제출.
- **실제:** 검수일은 2026-12-14인데 `deadline=2020-01-01T14:59:59.000Z`, `status=open`으로 저장되고 `challengeId=ch2`인 새 유효 커버가 생성됐다. 신규 생성의 기한 검증을 편집/공개/참여가 우회한다.
- **개선:** 생성·수정·공개 전이·제출 모두 동일한 날짜 규칙을 사용한다. 마감 시각에 접수가 닫혀야 하며 ‘open’ 문자열만으로 참여 가능 여부를 판단하지 않는다. 한국시간 경계를 명시한다.
- **소스:** `src/components/pages/ChallengeViews.tsx:159`, `:160`; `src/lib/domain.ts:80`의 `transitionChallenge`; `src/components/pages/SingView.tsx:31`, `:75`.
- **증거:** [마감일이 지난 상태의 관리 화면](screenshots/challenge-past-deadline-open-390x844.png), 실행 기록의 기한/커버 값.

### A05 — P1 — 사용자가 직접 등록한 커버 영상도 열 수 없음

- **재현:** `/songs/s1007/sing`에서 허용 URL 등록 → ‘곡 정보에서 확인’ → 새 커버 행.
- **실제:** 사용자 입력 URL까지 모두 `<span title="URL">시연 링크</span>`로 나온다. 클릭·키보드 이동 가능한 영상 링크가 없어 창작자가 제출물을 보고 선정하는 흐름이 끝나지 않는다. 더미 fixture 링크를 막는 판단 자체는 타당하다.
- **개선:** fixture의 가상 URL과 사용자가 제출한 URL을 명시적으로 구분한다. 사용자 제출 URL에는 검증된 외부 링크 및 새 창 안내를 제공한다. 실재 영상 판정/자동 통계 수집을 한 것처럼 표시하지 않는다.
- **소스:** `src/components/pages/SongDetailView.tsx:106`, `:119`; `src/components/pages/ChallengeViews.tsx` 참여작 목록; `src/lib/demo/fixtures.ts:145`.
- **증거:** 브라우저 DOM에서 새 커버의 URL은 `span.title`에만 존재. [등록 성공](screenshots/cover-success-390x844.png).

### A06 — P2 — 재생곡과 선택곡이 다르면 일시정지 후 이어듣기 대상이 바뀜

- **재현:** 홈 1005 재생 → 목록 1007 선택 → 플레이어의 일시정지 → 같은 위치의 재생 버튼 클릭.
- **실제:** 일시정지 직후 플레이어가 1007 ‘미리듣기’로 바뀌며 다음 클릭은 1007을 처음부터 재생한다. 1005 오디오는 멈춰 있지만 사용자가 기대하는 이어듣기 경로가 사라진다.
- **판단:** `docs/DECISIONS.md` D-07에 ‘멈춘 상태면 선택곡을 따라감’이 명시되어 있다. 우발적 구현 실수라기보다 독립 검수에서 지적하는 UX 정책 문제다.
- **개선:** paused/error에서도 현재 오디오의 곡 식별을 보존하고 ‘선택곡 재생’을 별도 명확한 조작으로 제공한다. 선택곡과 재생곡 구분 원칙을 계속 유지한다.
- **소스:** `src/components/Dock.tsx:32`, `:33`, `:46`; `src/lib/audio.ts`.
- **증거:** [일시정지 후 다른 곡 표시](screenshots/player-pause-switch-390x844.png).

### A07 — P1 — MR이 하단 플레이어와 분리돼 숨은 재생·동시 재생 발생

- **재현:** `/songs/s1005`에서 MR의 기본 재생 버튼 클릭 → 하단 ‘탐색’ → 하단 ‘미리듣기’ 클릭.
- **실제:** 이동 후 MR DOM은 폭/높이 0으로 숨겨졌지만 `paused=false`, `currentTime`이 증가한다. 하단은 MR 재생을 반영하지 않고 ‘미리듣기’이며, 클릭하면 글로벌 원곡도 별도 재생되어 두 오디오가 동시에 `paused=false`가 된다.
- **개선:** 원곡/MR을 단일 글로벌 재생 모델의 트랙 모드로 통합하고 곡·모드·재생 상태를 표시한다. 다른 소스를 시작하면 이전 소스를 정지한다. 페이지가 DOM에 보존될 수 있다는 Next.js 동작을 고려해야 한다.
- **소스:** `src/components/pages/SongDetailView.tsx:156`; `src/lib/audio.ts:12`; `src/components/Dock.tsx:22`.
- **증거:** [탐색 화면 뒤에서 MR 재생](screenshots/mr-hidden-playing-390x844.png). 실제 네이티브 버튼 클릭 후 MR 시간 `0.176→1.236초`, 숨겨진 크기 `0×0`; 다음 원곡 `0.211초`, MR `1.651초`, 둘 다 재생 중.

### A08 — P2 — 비공개 등록곡을 본인도 열거나 보완할 수 없음

- **재현:** 무료 등록 성공 → ‘MY에서 보기’ → 시연 로그인 → 등록곡 클릭. 또는 기존 비공개 1012 클릭. 운영자에서 1012 ‘공개 보류, 보완 요청’ 후 MY 확인.
- **실제:** 비공개 행의 링크는 `/my`로 자기 자신이다. 상세·권리 보완 화면이 없다. 거절된 상태 `rejected`도 ‘권리 확인 대기 중’으로 표시된다. 비로그인 상태에서 등록은 되지만 성공 후 MY는 로그인 안내를 거친다.
- **개선:** 소유자의 비공개 상세/보완 동선을 마련하고 pending/rejected/confirmed를 구분한다. Phase1 데모 계정 안내와 등록→MY 연결도 일관되게 한다. 타인에게 비공개곡을 공개하는 방식으로 해결하지 않는다.
- **소스:** `src/components/pages/AccountViews.tsx:100`, `:105`; `src/components/pages/SongDetailView.tsx:28`; `src/components/pages/UploadView.tsx:78`.
- **증거:** [등록 후 MY](screenshots/my-private-song-390x844.png), [거절 후에도 대기 표시](screenshots/rejected-song-shown-pending-390x844.png).

### A09 — P2 — 챌린지 초안의 제목·보상 제안을 수정할 수 없음

- **재현:** 챌린지를 ‘작성 중으로 저장’ → 상세 ‘수정’.
- **실제:** 설명과 마감일 입력만 나온다. 도메인 규칙은 draft에서 title/description/rewardOffer/deadline 수정 가능하다고 정의하지만 화면은 제목·보상을 제공하지 않는다.
- **개선:** 상태별 허용 필드로 폼을 구성한다. 초안은 제목·설명·보상·마감일을 수정하고, 모집 중에는 설명·기한 연장만 허용하는 규칙을 유지한다.
- **소스:** `src/lib/domain.ts:99`; `src/components/pages/ChallengeViews.tsx:94`, `:154`.
- **증거:** [초안 수정 폼](screenshots/challenge-empty-deadline-390x844.png), 검사된 필드 `ed-desc`, `ed-dl`만 존재.

### A10 — P2 — 데모와 실제 동작 설명이 일부 모순됨

- **재현:** 헤더 DEMO 툴팁 확인 → 예약 후 reload; 커버 제출 성공 안내 확인; 곡 등록/증명 화면의 시각 설명 확인.
- **실제:** 툴팁은 ‘데이터는 저장되지 않아요’지만 localStorage에 저장·복원된다. 제출 성공은 ‘창작자에게 알림이 가요’라고 하지만 알림은 fixture이며 새 알림 생성/발송이 없다. ‘서버 등록시각’ 표현과 실제 브라우저 시각/fixture도 구분되지 않는다. 테스트 톤 안내는 원곡 재생 버튼 가까이에 없다.
- **개선:** ‘이 브라우저에만 저장, 실제 알림 발송 없음, 파일은 서버에 업로드하지 않음, 테스트 톤 재생, 브라우저 시각/시연 기록’을 해당 결정 지점에 표시한다. DEMO 배지만으로 실제 완료를 단정하는 문구를 상쇄하지 않는다.
- **소스:** `src/components/AppHeader.tsx:22`; `src/components/pages/SingView.tsx:59`; `src/lib/store.ts:86`, `:104`; `src/components/pages/SongDetailView.tsx:193`; `src/components/pages/UploadView.tsx:32`, `:132`; `src/components/pages/ProofAdminViews.tsx:28`.
- **증거:** [커버 성공 안내](screenshots/cover-success-390x844.png), [곡 등록 성공](screenshots/upload-success-390x844.png).

### A11 — P2 — 영상이 아닌 SNS 채널 주소를 유효 커버로 인정

- **재현:** `/songs/s1008/sing` → `https://www.youtube.com/@AuditChannel` 입력 → 동의 → 제출.
- **실제:** ‘커버를 등록했어요’, status=valid로 저장되고 첫 커버/목소리 수에 반영된다. 검증은 호스트와 루트 경로가 아닌지만 확인한다.
- **개선:** 지원하는 각 플랫폼의 단일 영상 경로와 필수 식별자 패턴을 검증한다. 채널·프로필·검색·재생목록 주소를 거부한다. URL 문법 통과와 실제 영상 실재/권리 확인을 구분한다. 임의 서버 fetch를 추가하지 않는다.
- **소스:** `src/lib/domain.ts:108`, `:140`; `src/components/pages/SingView.tsx:75`.
- **증거:** [채널 주소 등록 성공](screenshots/channel-url-accepted-390x844.png).

### A12 — P2 — 모바일 탐색에서 주요 곡명이 과도하게 잘림

- **재현:** 360×800에서 `/explore` 기본 목록 확인.
- **실제:** ‘봄날의 정류…’, ‘바다로 가는…’, ‘할머니의 손…’ 등으로 보인다. 번호 60px·긴 모집 상태·간격을 고정해 제목 영역이 좁다. 문서 가로 넘침은 없어도 핵심 정보를 읽기 어렵다.
- **개선:** 작은 화면에서 상태를 둘째 줄로 옮기거나 짧은 상태 배지+목소리 숫자로 표시하고 제목에 우선 공간을 준다. 일반 길이 곡명은 한두 줄로 확인 가능하게 한다. 선곡기의 파란 목록 정체성은 유지한다.
- **소스:** `src/components/pages/ExploreView.tsx:140`, `:142`, `:147`; `src/components/ui.tsx`의 `RowLink`.
- **증거:** [360 탐색](screenshots/explore-360x800.png). 최종 360 측정에서 ‘바다로 가는 버스’ 내용 폭120px/표시102px, ‘할머니의 손편지’ 116px/99px.

### A13 — P2 — 권리 승인/보류는 감사 기록 없이 목록에서 사라짐

- **재현:** `/admin` → 1012 ‘공개 보류, 보완 요청’ → 관리 목록과 저장 상태 확인.
- **실제:** rightsStatus만 pending→rejected로 바뀌고 대기 목록에서 사라진다. actor/시각/사유/이전 상태를 저장하는 흐름이 없고 기존 reports 수도 2로 동일하다. 화면의 ‘모든 처리는 감사 로그에 남아요’와 불일치한다. 소스상 ‘확인, 공개’도 단순 updateSong만 호출한다.
- **개선:** Phase1 로컬 시연에서도 권리 처리 기록을 남기고 처리 이력·보완 사유를 다시 볼 수 있게 한다. 서버의 보안 감사 로그 구현은 Phase2 승인 후 별도로 수행한다.
- **소스:** `src/components/pages/ProofAdminViews.tsx:120`, `:178`, `:181`; `src/lib/store.ts:96`의 `updateSong`.
- **증거:** 실제 rejected 상태 전환 및 [MY 결과](screenshots/rejected-song-shown-pending-390x844.png); 권리 처리 코드 읽기 교차 확인.

### A14 — P3 — 모바일 오디오 오류 복구 안내가 말줄임됨

- **재현:** 390×844 홈에서 테스트용으로 `**/demo-audio/*.mp3` 요청을 차단하고 미리듣기 클릭.
- **실제:** ‘음원을 불러오지 못했어요. 네트워크를 확…’으로 복구 안내가 잘린다. 다시 시도 버튼 자체는 정상 동작한다.
- **개선:** 짧은 상태 문구와 자세한 오류를 펼칠 수 있는 영역 또는 줄바꿈을 제공한다. 하단 메뉴/플레이어 높이 및 safe-area도 함께 검증한다.
- **소스:** `src/components/Dock.tsx:69`의 `truncate`.
- **증거:** [오디오 오류](screenshots/audio-error-390x844.png). 의도적 실패 실험이며 자연 발생 장애로 집계하지 않는다.

## 7. 요구사항 대비 구현/누락/미검증 구분

| 요구 영역 | 현재 분류 | 비고 |
|---|---|---|
| 원본 기반 홈, 선택/예약/검색, 모바일/PC | 구현·직접 검증 | 디자인 승인은 사용자 결정. A12/A14 수정 권고 |
| 페이지 간 글로벌 원곡 재생 | 구현·직접 검증 | A06 UX, A07 MR 관리 별도 결함 |
| 무료 등록·권리 입력·해시 | 브라우저 시연 구현 | 원본 파일 실제 저장/서버 UTC 기록은 Phase2 예정 |
| 커버 제출·첫 커버 상태 변경 | 로컬 시연 구현 | A01/A05/A11로 제품 흐름 불완전 |
| 챌린지 생성/수정/마감/선정 | 부분 구현 | A03/A04/A09 수정 필요 |
| 제작자·가창자 프로필, MY | 시연 구현 | 동일 계정 양 역할 확인. 비공개곡 보완 A08 |
| 실제 로그인·권한·DB·API | 미구현, 승인 전 의도적 보류 | Phase1 결함으로 간주하지 않음. 실제 보안 미검증 |
| 신고/운영자 처리 | 로컬 시연 구현 | A02/A13. /admin 공개 접근은 명시된 시연 설계이며 실제 RBAC 검증 아님 |
| 알림 | 고정 fixture/읽음 시연 | 새 이벤트 알림 미구현. 실제 발송 문구는 A10 |
| 기본 무결성/증명 | fixture+로컬 해시+TEST 미리보기 | 외부 신뢰 토큰/실제 결제 비활성은 요구 준수 |
| 서버 파일 검증·rate limit·XSS/CSRF/IDOR/SSRF | 미검증/Phase2 미구현 | 본 검수는 침투 테스트가 아님 |
| 원곡·커버 권리 및 법률 적합성 | 미검증 | 문구/입력 UI를 확인했을 뿐 실제 권리를 검증하지 않음 |
| 영상 저장·인코딩·AI 생성·녹음/믹싱·채팅·자동 SNS 통계 | 요구사항 범위 밖 | 누락 결함으로 요구하지 않음 |
| 보상금 수납·예치·정산·지급 보증 | 요구사항상 금지 | 구현하지 않는 것이 맞음 |
| 실제 다중 계정·동시 사용·브라우저 간 데이터 공유 | 미검증 | 현재 로컬 저장만 있음 |
| 실기기·실제 키보드·모바일 오디오 정책·백그라운드 재생 | 미검증 | Chromium viewport 결과를 대신 사용하지 말 것 |
| 전체 접근성/대비 자동 검증·스크린리더·200% 확대·부하·장시간 재생 | 미검증 | 색상 샘플·기본 키보드 동작만 확인 |

## 8. 콘솔·네트워크 및 검수 절차상 한계

- 초기 화면 순회/정상 동선에서 자연 발생 HTTP4xx/5xx 및 처리되지 않은 JS 예외는 관찰되지 않았다. 후속 경계값 검수에서 **빈 날짜 저장의 `Invalid time value` 1건**을 확인했다.
- 초기 수집 기록에 `net::ERR_ABORTED` 10건이 있다. RSC prefetch/정적 chunk 요청에 대한 빠른 페이지 이동·context 종료 구간의 취소다. 실제 메뉴 클릭을 URL 도착까지 기다리며 재검증했을 때 이동에 성공했다. 이를 서버 장애로 단정하지 않는다.
- 의도적 음원 요청 차단으로 `net::ERR_FAILED` 및 콘솔 resource error가 각각 1건 발생했고 차단 해제 후 재생이 회복됐다.
- 의도적으로 없는 `/no-such-audit`를 방문해 HTTP404 및 콘솔 resource error가 각각 1건 발생했다. 복구 화면은 정상 표시됐다.
- 기존 테스트 fixture가 resource/network 오류를 광범위하게 제외하는 것을 읽었지만, 이번 검수는 독립 이벤트 수집으로 실패를 따로 분류했다.
- 초기 검수 스크립트에서 접근성 이름 불일치, 없는 select 옵션 값, Next.js 보존 화면/전역 버튼과의 선택자 중복이 있었다. 가시성·scope·정확한 값을 보정해 해당 동선을 재검증했다. 이런 실행 도구 오류를 제품 결함이나 제품 테스트 통과로 세지 않았다. 임시 스크립트 괄호 오류도 실행 전 수정했다.
- 일반 화면 캡처는 기본 데이터 상태다. 기능 검수 캡처는 독립 브라우저의 로컬 변경 상태다. 외부 링크의 실제 콘텐츠와 청취 음질은 검증하지 않았다.

## 9. 수정 우선순위와 재검수 종료 조건

1. **P1 우선:** A01/A02/A03/A04/A05/A07. 참여 의도와 저장 결과 일치, 실제 게시중단, 예외 없는 날짜 검증, 기한 준수, 제출물 접근, 단일 오디오 제어를 완성한다.
2. **P2:** A06/A08/A09/A10/A11/A12/A13. 시연 사용자도 막힘 없이 자신의 등록·제출·보완 결과를 이해하고 사용할 수 있게 한다.
3. **P3:** A14 안내 가독성을 보완한다.
4. 수정 후 동일 5개 viewport, 전체 메뉴, 각 이슈의 재현·반례를 다시 검증하고 console/pageerror/requestfailed를 원인별로 기록한다.
5. 원본 스타일을 유지한 변경 전/후 캡처로 디자인 재검수를 요청한다. Phase2/배포/실제 결제는 별도 승인 전 진행하지 않는다.

구체적인 실행 지시와 수용 기준은 [CLAUDE_FIX_PROMPT.md](CLAUDE_FIX_PROMPT.md)에 정리했다.

## 10. 스크린샷 찾아보기

- [360 홈](screenshots/home-360x800.png) · [390 홈](screenshots/home-390x844.png) · [430 홈](screenshots/home-430x932.png) · [768 홈](screenshots/home-768x1024.png) · [1440 홈](screenshots/home-1440x900.png)
- 기본 13개 화면의 파일 접두사: `home`, `explore`, `upload`, `challenges`, `my`, `song`, `sing`, `challenge`, `challenge-new`, `login`, `notifications`, `proof`, `admin`.
- 각 파일명은 `{접두사}-{width}x{height}.png`. 이 65장은 정확한 viewport 크기다. `my-*`는 미로그인 진입 화면이며 로그인 후 MY는 `my-private-song-*` 등 별도 캡처다.
- `*-full.png` 및 일부 기능 증거는 전체 문서 높이 캡처다. 파일명 해상도는 캡처 당시 viewport를 뜻하며 이미지 자체 높이는 더 클 수 있다.
- `number-pad-touch-*`, `upload-bottom-touch-*`는 모바일/터치 에뮬레이션이며 실제 OS 키보드는 포함하지 않는다.

## 11. 실행 증거 요약 및 전체 캡처 목록

- 최초 순회 시작 UTC: `2026-12-14T08:37:41.001Z`; 최초 묶음 종료 UTC: `2026-12-14T08:38:25.701Z`. 이후 경계값·최종 검수를 추가 수행했다.
- Chromium: `160.0.8195.19`.
- 문서 폭 검사: 65개 화면/viewport 조합, 가로 넘침 0건(의도된 가로 필터 스크롤 제외).
- 제출 버튼 도크 가림 검사: 3개 폼 × 5개 viewport = 15개 조합 모두 접근 가능.
- 후속 pageerror 원문: `Invalid time value` (`/challenges/ch2`).

핵심 원시 관측값(브라우저 상태를 읽은 값이며 저장 상태를 주입하지 않음):

```json
{
  "global playback route continuation and pause selection": {
    "first": [
      {
        "src": "http://127.0.0.1:3000/demo-audio/tone-1005.mp3",
        "time": 0.718597,
        "paused": false,
        "ready": 4
      }
    ],
    "next": [
      {
        "src": "http://127.0.0.1:3000/demo-audio/tone-1005.mp3",
        "time": 1.460703,
        "paused": false,
        "ready": 4
      }
    ]
  },
  "challenge participation context": {
    "selected": "",
    "url": "http://127.0.0.1:3000/songs/s1005/sing",
    "cover": {
      "id": "c-1797237497439",
      "songId": "s1005",
      "singerId": "u-haneulsu",
      "url": "https://youtu.be/AuditChallenge001",
      "platform": "youtube",
      "status": "valid",
      "note": "",
      "createdAt": "2026-12-14T08:38:17.439Z"
    }
  },
  "pause loss stable verification": {
    "paused": {
      "label": "미리듣기\n첫눈 예보 목소리 0\n\n예약",
      "audio": [
        {
          "src": "http://127.0.0.1:3000/demo-audio/tone-1005.mp3",
          "time": 0.023481,
          "paused": true
        }
      ]
    },
    "replay": [
      {
        "src": "http://127.0.0.1:3000/demo-audio/tone-1007.mp3",
        "time": 0.264417,
        "paused": false
      }
    ]
  },
  "draft incomplete editing and empty date crash": {
    "controls": [
      {
        "id": "ed-desc",
        "type": "textarea",
        "value": "첫눈이 오는 날 올릴 커버를 모읍니다."
      },
      {
        "id": "ed-dl",
        "type": "date",
        "value": "2027-02-15"
      }
    ],
    "emptyAlerts": [
      ""
    ],
    "ch": {
      "id": "ch2",
      "songId": "s1007",
      "ownerId": "u-haneulsu",
      "title": "첫눈 예보 겨울 커버",
      "description": "첫눈이 오는 날 올릴 커버를 모읍니다.",
      "rewardOffer": null,
      "deadline": "2020-01-01T14:59:59.000Z",
      "status": "open",
      "selectedCoverIds": [],
      "rewardConfirmedByParties": false
    },
    "pastDeadlineEntry": {
      "id": "c-1797237661433",
      "songId": "s1007",
      "singerId": "u-haneulsu",
      "url": "https://youtu.be/AuditPastDate",
      "platform": "youtube",
      "status": "valid",
      "note": "",
      "createdAt": "2026-12-14T08:41:01.433Z",
      "challengeId": "ch2"
    }
  },
  "MR native click continues hidden and overlaps": {
    "before": {
      "paused": false,
      "time": 0.176458
    },
    "hidden": [
      {
        "paused": false,
        "time": 1.236002,
        "width": 0,
        "height": 0
      }
    ],
    "overlap": {
      "global": [
        {
          "src": "http://127.0.0.1:3000/demo-audio/tone-1005.mp3",
          "paused": false,
          "time": 0.210945
        }
      ],
      "native": [
        {
          "src": "http://127.0.0.1:3000/demo-audio/tone-1005.mp3",
          "paused": false,
          "time": 1.650718
        }
      ]
    }
  }
}
```

전체 **94장**. 원본 이미지 자체를 변경하거나 재생성하지 않았다.

<details>
<summary>파일별 실제 이미지 크기</summary>

| 파일 | 실제 PNG 크기 |
|---|---|
| [admin-1440x900.png](screenshots/admin-1440x900.png) | 1440×900 |
| [admin-360x800.png](screenshots/admin-360x800.png) | 360×800 |
| [admin-390x844-full.png](screenshots/admin-390x844-full.png) | 390×1171 |
| [admin-390x844.png](screenshots/admin-390x844.png) | 390×844 |
| [admin-430x932.png](screenshots/admin-430x932.png) | 430×932 |
| [admin-768x1024.png](screenshots/admin-768x1024.png) | 768×1024 |
| [audio-error-390x844.png](screenshots/audio-error-390x844.png) | 390×844 |
| [audio-loading-390x844.png](screenshots/audio-loading-390x844.png) | 390×844 |
| [audio-unavailable-360x800.png](screenshots/audio-unavailable-360x800.png) | 360×800 |
| [challenge-1440x900.png](screenshots/challenge-1440x900.png) | 1440×900 |
| [challenge-360x800.png](screenshots/challenge-360x800.png) | 360×800 |
| [challenge-390x844-full.png](screenshots/challenge-390x844-full.png) | 390×1170 |
| [challenge-390x844.png](screenshots/challenge-390x844.png) | 390×844 |
| [challenge-430x932.png](screenshots/challenge-430x932.png) | 430×932 |
| [challenge-768x1024.png](screenshots/challenge-768x1024.png) | 768×1024 |
| [challenge-context-lost-390x844.png](screenshots/challenge-context-lost-390x844.png) | 390×1525 |
| [challenge-empty-deadline-390x844.png](screenshots/challenge-empty-deadline-390x844.png) | 390×844 |
| [challenge-new-1440x900.png](screenshots/challenge-new-1440x900.png) | 1440×900 |
| [challenge-new-360x800.png](screenshots/challenge-new-360x800.png) | 360×800 |
| [challenge-new-390x844.png](screenshots/challenge-new-390x844.png) | 390×844 |
| [challenge-new-430x932.png](screenshots/challenge-new-430x932.png) | 430×932 |
| [challenge-new-768x1024.png](screenshots/challenge-new-768x1024.png) | 768×1024 |
| [challenge-past-deadline-open-390x844.png](screenshots/challenge-past-deadline-open-390x844.png) | 390×844 |
| [challenge-selected-390x844.png](screenshots/challenge-selected-390x844.png) | 390×1427 |
| [challenges-1440x900.png](screenshots/challenges-1440x900.png) | 1440×900 |
| [challenges-360x800.png](screenshots/challenges-360x800.png) | 360×800 |
| [challenges-390x844.png](screenshots/challenges-390x844.png) | 390×844 |
| [challenges-430x932.png](screenshots/challenges-430x932.png) | 430×932 |
| [challenges-768x1024.png](screenshots/challenges-768x1024.png) | 768×1024 |
| [channel-url-accepted-390x844.png](screenshots/channel-url-accepted-390x844.png) | 390×844 |
| [cover-success-390x844.png](screenshots/cover-success-390x844.png) | 390×844 |
| [explore-1440x900.png](screenshots/explore-1440x900.png) | 1440×900 |
| [explore-360x800.png](screenshots/explore-360x800.png) | 360×800 |
| [explore-390x844.png](screenshots/explore-390x844.png) | 390×844 |
| [explore-430x932.png](screenshots/explore-430x932.png) | 430×932 |
| [explore-768x1024.png](screenshots/explore-768x1024.png) | 768×1024 |
| [home-1440x900.png](screenshots/home-1440x900.png) | 1440×900 |
| [home-360x800.png](screenshots/home-360x800.png) | 360×800 |
| [home-390x844.png](screenshots/home-390x844.png) | 390×844 |
| [home-430x932.png](screenshots/home-430x932.png) | 430×932 |
| [home-768x1024.png](screenshots/home-768x1024.png) | 768×1024 |
| [login-1440x900.png](screenshots/login-1440x900.png) | 1440×900 |
| [login-360x800.png](screenshots/login-360x800.png) | 360×800 |
| [login-390x844.png](screenshots/login-390x844.png) | 390×844 |
| [login-430x932.png](screenshots/login-430x932.png) | 430×932 |
| [login-768x1024.png](screenshots/login-768x1024.png) | 768×1024 |
| [mr-concurrent-390x844.png](screenshots/mr-concurrent-390x844.png) | 390×844 |
| [mr-hidden-playing-390x844.png](screenshots/mr-hidden-playing-390x844.png) | 390×844 |
| [my-1440x900.png](screenshots/my-1440x900.png) | 1440×900 |
| [my-360x800.png](screenshots/my-360x800.png) | 360×800 |
| [my-390x844.png](screenshots/my-390x844.png) | 390×844 |
| [my-430x932.png](screenshots/my-430x932.png) | 430×932 |
| [my-768x1024.png](screenshots/my-768x1024.png) | 768×1024 |
| [my-private-song-390x844.png](screenshots/my-private-song-390x844.png) | 390×844 |
| [notifications-1440x900.png](screenshots/notifications-1440x900.png) | 1440×900 |
| [notifications-360x800.png](screenshots/notifications-360x800.png) | 360×800 |
| [notifications-390x844.png](screenshots/notifications-390x844.png) | 390×844 |
| [notifications-430x932.png](screenshots/notifications-430x932.png) | 430×932 |
| [notifications-768x1024.png](screenshots/notifications-768x1024.png) | 768×1024 |
| [number-not-found-390x844.png](screenshots/number-not-found-390x844.png) | 390×844 |
| [number-pad-touch-360x800.png](screenshots/number-pad-touch-360x800.png) | 360×800 |
| [player-pause-switch-390x844.png](screenshots/player-pause-switch-390x844.png) | 390×844 |
| [profile-390x844.png](screenshots/profile-390x844.png) | 390×844 |
| [proof-1440x900.png](screenshots/proof-1440x900.png) | 1440×900 |
| [proof-360x800.png](screenshots/proof-360x800.png) | 360×800 |
| [proof-390x844-full.png](screenshots/proof-390x844-full.png) | 390×1204 |
| [proof-390x844.png](screenshots/proof-390x844.png) | 390×844 |
| [proof-430x932.png](screenshots/proof-430x932.png) | 430×932 |
| [proof-768x1024.png](screenshots/proof-768x1024.png) | 768×1024 |
| [queue-390x844.png](screenshots/queue-390x844.png) | 390×844 |
| [rejected-song-shown-pending-390x844.png](screenshots/rejected-song-shown-pending-390x844.png) | 390×844 |
| [sing-1440x900.png](screenshots/sing-1440x900.png) | 1440×900 |
| [sing-360x800.png](screenshots/sing-360x800.png) | 360×800 |
| [sing-390x844-full.png](screenshots/sing-390x844-full.png) | 390×1412 |
| [sing-390x844.png](screenshots/sing-390x844.png) | 390×844 |
| [sing-430x932.png](screenshots/sing-430x932.png) | 430×932 |
| [sing-768x1024.png](screenshots/sing-768x1024.png) | 768×1024 |
| [song-1440x900.png](screenshots/song-1440x900.png) | 1440×900 |
| [song-360x800.png](screenshots/song-360x800.png) | 360×800 |
| [song-390x844-full.png](screenshots/song-390x844-full.png) | 390×2119 |
| [song-390x844.png](screenshots/song-390x844.png) | 390×844 |
| [song-430x932.png](screenshots/song-430x932.png) | 430×932 |
| [song-768x1024.png](screenshots/song-768x1024.png) | 768×1024 |
| [song-takedown-status-390x844.png](screenshots/song-takedown-status-390x844.png) | 390×1282 |
| [song-takedown-still-public-390x844.png](screenshots/song-takedown-still-public-390x844.png) | 390×844 |
| [test-certificate-390x844.png](screenshots/test-certificate-390x844.png) | 390×1548 |
| [upload-1440x900.png](screenshots/upload-1440x900.png) | 1440×900 |
| [upload-360x800.png](screenshots/upload-360x800.png) | 360×800 |
| [upload-390x844-full.png](screenshots/upload-390x844-full.png) | 390×2268 |
| [upload-390x844.png](screenshots/upload-390x844.png) | 390×844 |
| [upload-430x932.png](screenshots/upload-430x932.png) | 430×932 |
| [upload-768x1024.png](screenshots/upload-768x1024.png) | 768×1024 |
| [upload-bottom-touch-360x800.png](screenshots/upload-bottom-touch-360x800.png) | 360×800 |
| [upload-success-390x844.png](screenshots/upload-success-390x844.png) | 390×844 |

</details>
