# SINGIT Claude 수정 보고서 독립 재검수

검수일: 2026-12-14 (KST) · 실제 대상: http://127.0.0.1:3000

## 결론

**현재 3000번 서비스는 수정 전 빌드를 제공하고 있다. 따라서 Claude 수정 보고서의 ‘A01~A14 수정 완료’를 현재 서비스 기준으로 승인할 수 없다.** 기존 14개 항목에 해당하는 문제가 실제 브라우저에서 모두 다시 확인됐다.

이를 ‘Claude가 소스를 전혀 수정하지 않았다’거나 ‘수정본의 14개 항목이 전부 실패했다’는 뜻으로 해석하면 안 된다. 디스크에는 수정 코드와 별도의 테스트 빌드가 있으며, Claude 보고서 자체가 3000번 서버는 이전 빌드로 유지했다고 명시한다. **실행 대상과 수정 결과의 불일치가 우선 원인**이다.

별도로 수정된 소스의 날짜 함수를 메모리에서 직접 실행해 **설명만 수정할 때 동일 마감일을 단축으로 오판하는 잔여 결함 R02**를 확인했다. 수정본도 추가 수정·회귀 검증이 필요하다.

## 1. 비교한 자료와 검증 수준

| 대상 | 확인 방법 | 판정 범위 |
|---|---|---|
| [CLAUDE_FIX_REPORT.md](CLAUDE_FIX_REPORT.md) | 전체 보고서 읽기 | 수정 주장·실행 환경·미검증 범위 확인 |
| http://127.0.0.1:3000 | 새 Chromium context에서 Playwright 클릭·입력·재생·상태 관측 | 실제 제공 중인 구형 화면/동작 확인 |
| 현재 src 및 tests | 관련 도메인·플레이어·영상 링크·MY·챌린지·저장소·회귀 테스트 읽기 | 수정 코드의 존재와 구현 방식 확인, 전체 동작 보증 아님 |
| 수정 도메인 함수 | TypeScript를 메모리에서 CommonJS로 변환해 `applyChallengeEdit` 직접 실행 | R02 및 날짜 관련 4개 사례 독립 검증 |
| `.run/test-summary.txt`, `.run/test-output.txt` | 저장된 로그 읽기 | PASS 및 `146 passed (53.8s)` 기록 존재. 이번에 재실행한 결과는 아님 |
| `.next-test` | BUILD_ID 확인 | 별도 빌드 존재. 이 빌드의 전체 브라우저 동작은 이번에 미검증 |

원래 검수 보고서·Claude 수정 보고서·기존 증거는 변경하지 않았다. 서비스 소스·설정·빌드·서버 프로세스도 변경하지 않았다. 독립 브라우저의 로컬 시연 상태만 조작했다. 이번 산출물은 이 문서와 `recheck-screenshots/`다. 실행 도구와 원시 기록은 `/tmp/`에 두었다.

## 2. R01 — P1 — 수정본이 검수 URL에 반영되지 않음

### 근거

1. `CLAUDE_FIX_REPORT.md:41`은 실행 중인 3000번 수정 전 서버를 유지하고, 수정본은 `SINGIT_DIST_DIR=.next-test`로 별도 빌드해 3200번에서 캡처한 뒤 그 임시 서버를 종료했다고 설명한다.
2. `next.config.ts:5`는 기본 빌드 디렉터리로 `.next`, 환경변수 지정 시 별도 디렉터리를 사용한다.
3. `.next/BUILD_ID`는 `C8gIbdL1ouuYf2BWquuN-`이며 파일 시각은 17:04 KST다. `.next-test/BUILD_ID`는 `e7kF4TmaIxUHCWWOrCroH`이며 21:55 KST다. 서로 다른 빌드다. 디렉터리 ID만으로 활성 프로세스를 단정하지 않고 아래 실제 UI 결과로 교차 확인했다.
4. 현재 헤더 툴팁은 여전히 ‘데이터는 저장되지 않아요’, MR은 상세 내부 `<audio controls>`, 챌린지 참여 링크에는 `?challenge=ch1`이 없다. 수정 소스 및 Claude 캡처와 명확히 다르다.
5. 최초 검수 때와 현재 HTTP 헤더의 ETag `"5035c0uo6wf1c"`, Content-Length `20460`도 같다. HTTP200은 서버가 응답한다는 뜻이지 수정본 반영 증거가 아니다.

### 대응

수정 결과를 검수할 수 있는 실행 대상을 먼저 일치시켜야 한다. 승인된 절차로 수정 빌드를 실행하고 그 주소/빌드 ID를 명시하거나, 별도 검수 서버를 제공한 뒤 해당 주소에서 다시 확인한다. 기존 ‘서버를 임의로 종료하지 않는다’ 지시가 있으므로 이번 검수에서는 서버 교체·재시작을 하지 않았다.

`bash scripts/start.sh`를 다시 실행하는 것만으로 최신화된다고 가정하지 말 것. 해당 스크립트는 기존 PID가 살아 있으면 빌드 전에 ‘이미 실행 중’으로 종료한다. 빌드와 실행 프로세스가 어떤 디렉터리를 사용하는지 확인해야 한다. 실행 중 `.next`를 덮어쓰는 방식으로 임의 교체하지 말 것.

## 3. 3000번 서비스에서 A01~A14 재현 결과

아래는 **현재 서비스 결과**다. 수정본 전체 회귀 결과와 구분한다. 모든 시나리오는 새 검수 브라우저의 로컬 시연 데이터에서 수행했다.

| 항목 | 직접 수행한 동작 | 실제 결과 | 판정 |
|---|---|---|---|
| A01 | ch1 ‘이 챌린지에 참여하기’ → URL 제출 | `/songs/s1005/sing`, 선택값 빈 문자열, 저장 커버에 challengeId 없음 | 미반영 |
| A02 | s1002 스팸 신고 → 관리자 게시중단 → 검색/상세 | 신고만 게시중단, 검색 1건, 상세 제목 ‘네온 산책’ | 미반영 |
| A03 | ch2 수정 → 날짜 비우기 → 저장 | `pageerror: Invalid time value`, 유효한 필드 오류 안내 없음 | 미반영 |
| A04 | ch2 날짜2020-01-01 저장 → 공개 → 참여 제출 | 과거 기한으로 status=open, 새 커버에 challengeId=ch2 저장 | 미반영 |
| A05 | 새로 제출한 커버의 상세 확인 | URL은 span의 title에만 존재, 외부 영상 앵커 0개 | 미반영 |
| A06 | 1005 재생 →1007 선택→일시정지→재생 | 플레이어가 1007로 바뀜, 다음 src=tone-1007, ‘선택곡 듣기’ 없음 | 미반영 |
| A07 | 상세 MR 기본 재생 버튼→탐색→미리듣기 | 숨은 MR 폭/높이0에서 재생 지속, 별도 원곡도 재생 | 미반영 |
| A08 | 관리자1012 보완 요청→로그인→MY 곡 클릭 | `/my` 자기 링크, rejected도 ‘권리 확인 대기 중’ | 미반영 |
| A09 | ch2 초안 수정 폼 확인 | 설명·마감일만 제공, 제목·보상 수정 입력 없음 | 미반영 |
| A10 | DEMO 툴팁·커버 성공·곡 상세 확인 | 저장되지 않음/알림이 감/서버 등록시각 문구 그대로 | 미반영 |
| A11 | YouTube `@RecheckChannel` 주소 제출 | ‘커버를 등록했어요’, valid 커버로 저장 | 미반영 |
| A12 | 탐색 5개 viewport 확인 | 360에서 제목 영역보다 내용 폭이 커 말줄임 유지 | 미반영 |
| A13 | 관리자1012 보완 요청 후 곡 상태 확인 | 사유 없이 rejected 전환, rightsLog 필드 없음 | 미반영 |
| A14 | 오디오 요청 의도적 차단 후 오류 확인 | `truncate`, 내용324px/표시217px로 복구 문장 잘림 | 미반영 |

추가 관측:

- MR은 탐색 이동 후 `paused=false`, `currentTime≈0.864`, 크기 `0×0`. 하단 원곡 시작 후 원곡 `≈0.166초`, MR `≈1.223초`로 둘 다 재생 중이었다.
- A12의 360 화면에서 ‘바다로 가는 버스’ 120px/표시102px, ‘할머니의 손편지’116px/표시99px. 360/390/430/768/1440의 문서 가로 넘침은 없었다. 글자 생략은 가로 넘침과 별개다.
- 빈 날짜의 JS 예외와 의도적 오디오 네트워크 실패를 분리 수집했다. 테스트를 위해 차단한 음원 오류를 자연 발생 장애로 보고하지 않는다.
- 새 수정 요소의 testid가 없다는 이유만으로 실패 처리하지 않았다. 기존 UI를 직접 조작하고 저장 결과·오디오 상태·문구를 확인했다.

### 시각 비교

- [실제3000 탐색360](recheck-screenshots/A12-explore-360x800.png)
- [Claude 수정본 탐색360](fix-screenshots/A12-explore-360x800.png)

두 이미지를 직접 열어 확인했다. 실제3000은 상태가 제목 옆을 차지해 곡명을 생략하고, Claude 캡처는 상태를 아래로 옮겨 제목을 보여 준다. 수정 캡처가 현재3000의 화면이라고 볼 수 없다.

## 4. R02 — P2 — 수정 소스에서도 동일 마감일을 단축으로 오판

**확인 수준: 수정된 함수의 실제 실행 + 호출부 소스 교차 확인. 수정 빌드의 UI에서 직접 재현한 것은 아니며, UI 재현은 미검증이다.**

### 입력 및 결과

검증 시각을 `2026-12-14T12:00:00+09:00`으로 고정했다. 모집 중인 ch1과 같은 데이터에서 기존 마감일은 `2027-01-31T14:59:59Z`다. 화면처럼 `{description: '수정 설명', deadlineDate: '2027-01-31'}`을 전달하면 아래 오류로 실패한다.

```json
{
  "ok": false,
  "errors": {
    "deadline": "참여 받는 중에는 마감일을 앞당길 수 없어요. 연장만 가능해요."
  }
}
```

같은 시각을 `2027-01-31T14:59:59.000Z`로 표현한 원본 데이터에서는 동일 입력이 성공한다. 기한 연장도 성공하며 빈 날짜는 이제 정상 오류를 반환한다. 즉 A03 개선의 일부는 함수 수준에서 확인했지만 설명만 수정하는 경계 조건이 남았다.

### 원인과 영향

- `src/lib/domain.ts:227`이 `d.iso < ch.deadline` 문자열 비교를 한다.
- 생성된 `d.iso`는 `.000Z`, 기존 fixture는 `Z`를 사용한다. 같은 시각이어도 문자열 비교는 앞당긴 것으로 판단한다.
- `src/components/pages/ChallengeViews.tsx:194`는 설명만 고쳐도 폼의 날짜 값을 함께 전달한다. 따라서 기본 ch1에서 기한 유지+설명 수정 흐름이 영향을 받는다.
- `tests/unit/domain.spec.ts:166` 이후의 기존 테스트는 제목/보상 금지·단축·연장을 확인하지만 동일 마감일 형식 차이를 다루지 않는다. 저장된 146개 통과 로그가 이 경계를 보증하지 않는다.

### 구체적 수정 지시

1. 검증된 두 날짜를 `Date.parse` 등으로 숫자 시각으로 비교하라. ISO 문자열의 소수초 표기에 의존하지 말 것.
2. ‘기존 Z + 새 .000Z’, ‘기존 .000Z + 새 .000Z’ 모두 같은 시각이면 설명 수정이 성공하도록 단위 테스트를 추가하라.
3. 고정 시각의 브라우저 테스트: ch1→창작자 시점→설명·마감 연장 수정→설명만 변경→저장→새로고침 후 설명 유지, 마감시각 불변.
4. 단축 거부·미래 연장 허용·빈 날짜 안내·지난 기한 공개/참여 거부도 함께 회귀 검증하라.

## 5. 수정 보고서의 신뢰 범위

- 관련 소스에 `?challenge=ID`, 날짜 검증 함수, 사용자 영상 링크 컴포넌트, 단일 글로벌 원곡/MR 플레이어, 소유자 곡 경로, 권리 처리 기록, `singit-demo-v3`, 모바일 제목 우선 표시가 존재하는 것을 확인했다.
- 보고서와 저장된 실행 로그에 테스트 통과 기록은 있다. 이번에 146개를 다시 실행하지 않았고, 그 결과를 독립 통과로 표기하지 않는다.
- ‘수정 전 29개 실패’에 신규 testid 부재가 포함됐다는 보고서의 한계 표시는 적절하다.
- 실제 인증·업로드 서버·서버 감사 로그·실제 알림·결제는 현재 Phase1 범위 밖의 보류 항목이다. 이번에도 구현 완료로 보지 않는다.
- 수정본의 실제 iOS/Android·Safari·Firefox·키보드/safe-area·청취 품질·외부 SNS 실재/권리는 미검증이다.

## 6. 승인 및 다음 검수 조건

**판정: 서비스 반영 확인 전 승인 보류 + R02 수정 필요.** 이전 점수를 수정본의 점수로 승계하거나 상향하지 않는다. 현재 서비스는 구형이므로 수정 후 품질을 점수로 평가할 유효한 실행 대상이 아직 일치하지 않는다.

다음 순서로 진행할 것:

1. R02를 수정하고 기한 유지+설명 수정 테스트를 추가한다.
2. 수정 빌드의 디렉터리/BUILD_ID/실행 주소를 명확히 한다. 기존 서버 교체는 사용자 승인된 범위에서만 수행한다.
3. 그 주소에서 A01~A14 전체 및 R02를 다시 재현한다. 특히 참여 연결·게시중단·MR 제어·비공개곡 보완·권리 이력을 확인한다.
4. 5개 viewport와 일반 원곡 페이지 이동 유지·자동재생 금지까지 재검증한다. 기존 증거와 별도 저장한다.

이번 검수에서는 서버를 중지하거나 수정본으로 교체하지 않았다.

## 7. 실행 기록 및 증거 목록

- 브라우저: Chromium `160.0.8195.19`.
- 시작: `2026-12-14T13:17:06.074Z` UTC; 종료: `2026-12-14T13:17:20.415Z` UTC.
- 실행 스크립트 오류: 0건.
- 새 PNG: 15장.

| 캡처 | 실제 크기 |
|---|---|
| [A01-challenge-submit-390x844.png](recheck-screenshots/A01-challenge-submit-390x844.png) | 390×844 |
| [A02-takedown-search-390x844.png](recheck-screenshots/A02-takedown-search-390x844.png) | 390×844 |
| [A03-empty-date-390x844.png](recheck-screenshots/A03-empty-date-390x844.png) | 390×844 |
| [A04-past-deadline-open-390x844.png](recheck-screenshots/A04-past-deadline-open-390x844.png) | 390×844 |
| [A05-cover-links-390x844.png](recheck-screenshots/A05-cover-links-390x844.png) | 390×844 |
| [A06-pause-selected-390x844.png](recheck-screenshots/A06-pause-selected-390x844.png) | 390×844 |
| [A07-hidden-mr-390x844.png](recheck-screenshots/A07-hidden-mr-390x844.png) | 390×844 |
| [A08-rejected-private-song-390x844.png](recheck-screenshots/A08-rejected-private-song-390x844.png) | 390×844 |
| [A11-channel-url-390x844.png](recheck-screenshots/A11-channel-url-390x844.png) | 390×844 |
| [A12-explore-1440x900.png](recheck-screenshots/A12-explore-1440x900.png) | 1440×900 |
| [A12-explore-360x800.png](recheck-screenshots/A12-explore-360x800.png) | 360×800 |
| [A12-explore-390x844.png](recheck-screenshots/A12-explore-390x844.png) | 390×844 |
| [A12-explore-430x932.png](recheck-screenshots/A12-explore-430x932.png) | 430×932 |
| [A12-explore-768x1024.png](recheck-screenshots/A12-explore-768x1024.png) | 768×1024 |
| [A14-error-clipping-390x844.png](recheck-screenshots/A14-error-clipping-390x844.png) | 390×844 |

### R02 독립 실행 결과

```json
[
  {
    "name": "description only with unchanged form date",
    "deadline": "2027-01-31T14:59:59Z",
    "input": {
      "description": "수정 설명",
      "deadlineDate": "2027-01-31"
    },
    "result": {
      "ok": false,
      "errors": {
        "deadline": "참여 받는 중에는 마감일을 앞당길 수 없어요. 연장만 가능해요."
      }
    }
  },
  {
    "name": "same time normalized milliseconds",
    "deadline": "2027-01-31T14:59:59.000Z",
    "input": {
      "description": "수정 설명",
      "deadlineDate": "2027-01-31"
    },
    "result": {
      "ok": true,
      "next": {
        "id": "ch1",
        "songId": "s1005",
        "ownerId": "u-dalmuri",
        "title": "엄마의 라디오",
        "description": "수정 설명",
        "rewardOffer": null,
        "deadline": "2027-01-31T14:59:59.000Z",
        "status": "open",
        "selectedCoverIds": [],
        "rewardConfirmedByParties": false
      }
    }
  },
  {
    "name": "extend date",
    "deadline": "2027-01-31T14:59:59Z",
    "input": {
      "description": "수정 설명",
      "deadlineDate": "2027-02-01"
    },
    "result": {
      "ok": true,
      "next": {
        "id": "ch1",
        "songId": "s1005",
        "ownerId": "u-dalmuri",
        "title": "엄마의 라디오",
        "description": "수정 설명",
        "rewardOffer": null,
        "deadline": "2027-02-01T14:59:59.000Z",
        "status": "open",
        "selectedCoverIds": [],
        "rewardConfirmedByParties": false
      }
    }
  },
  {
    "name": "blank date",
    "deadline": "2027-01-31T14:59:59Z",
    "input": {
      "deadlineDate": ""
    },
    "result": {
      "ok": false,
      "errors": {
        "deadline": "마감일을 고르세요."
      }
    }
  }
]
```

### 콘솔 및 네트워크 수집 원문

`intentional-audio-failure`는 검수 도구가 요청을 차단한 구간이다. `ERR_ABORTED`는 페이지 이동/요청 취소와 구분해서 해석한다.

```json
[
  {
    "phase": "normal",
    "kind": "requestfailed",
    "url": "http://127.0.0.1:3000/songs/s1005?_rsc=8RvL6GNPIzG7Q8BR",
    "text": "net::ERR_ABORTED"
  },
  {
    "phase": "normal",
    "kind": "requestfailed",
    "url": "http://127.0.0.1:3000/explore?focus=search&_rsc=y5uIUfDQA6olE3D1",
    "text": "net::ERR_ABORTED"
  },
  {
    "phase": "normal",
    "kind": "requestfailed",
    "url": "http://127.0.0.1:3000/notifications?_rsc=VTbOxAZ48APIcUlW",
    "text": "net::ERR_ABORTED"
  },
  {
    "phase": "normal",
    "kind": "requestfailed",
    "url": "http://127.0.0.1:3000/songs/s1005/sing?_rsc=uiT-cRysCl-Zb9ch",
    "text": "net::ERR_ABORTED"
  },
  {
    "phase": "normal",
    "kind": "pageerror",
    "url": "http://127.0.0.1:3000/challenges/ch2",
    "text": "Invalid time value"
  },
  {
    "phase": "intentional-audio-failure",
    "kind": "requestfailed",
    "url": "http://127.0.0.1:3000/demo-audio/tone-1005.mp3",
    "text": "net::ERR_FAILED"
  },
  {
    "phase": "intentional-audio-failure",
    "kind": "console",
    "url": "http://127.0.0.1:3000/",
    "text": "Failed to load resource: net::ERR_FAILED"
  }
]
```
