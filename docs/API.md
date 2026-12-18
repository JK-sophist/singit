# API — SINGIT 서버 API (Phase 2)

> 2026-12-15 갱신: Phase 2 독립 검수(`docs/audit/CODEX_PHASE2_AUDIT.md`) P2-01~06 대응. 아래 계약은 코드와 `tests/api/contract-examples.spec.ts`로 대조했다.
> 지금 보고 있는 서버가 어느 빌드인지는 `GET /api/health`의 `buildId`로 확인한다(“200을 준다 = 최신”이 아님). 기존 `:3000`은 Phase 1 빌드, `:3001`은 Phase 1 재검수용 빌드이며 이 API를 제공하지 않는다.

모든 경로는 `src/app/api/**/route.ts`, 공통 처리는 `src/server/http.ts`의 `api()` 래퍼, 업무 규칙은 `src/server/services/*`.

## 공통 규칙
- **응답 형식**: 성공 `{"ok":true,"data":…}`, 실패 `{"ok":false,"error":{"code","message","fields?","requestId"}}`. `message`는 화면에 그대로 보여 줄 수 있는 한국어 문장. 500은 내부 내용 없이 `requestId`만.
- **헤더·캐시**: 모든 API 응답 `Cache-Control: no-store`(브라우저·중간 캐시에 저장하지 않음), `x-request-id`. 예외는 음원 `/api/media/[id]`: `private, no-cache`(공유 캐시 금지, 매번 접근 검사). 429는 `Retry-After`.
- **인증**: 세션 쿠키 `singit_session`(HttpOnly, SameSite=Lax). 표의 권한 — 공개 / 회원(비로그인 401, 정지 계정 401) / 운영자(비로그인 401, 회원 403).
- **CSRF**: GET 외 모든 요청은 `x-csrf-token` 헤더(= 쿠키 `singit_csrf`, `/api/auth/me`가 발급) 필수, `Origin`이 Host와 같아야 함, `Sec-Fetch-Site: cross-site` 거부 → 403 `CSRF`.
- **본문**: JSON은 `Content-Type: application/json`만(아니면 415), 64KB 이하(413). 업로드는 `multipart/form-data`.
- **입력 검증**: zod. 잘못된 필드는 400 `BAD_REQUEST` + `fields: {필드: 문장}`.
- **보이지 않는 대상은 404**: 비공개·게시중단 곡, 남의 작성 중 챌린지는 존재 여부를 드러내지 않는다.

## 인증·계정
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| GET | `/api/auth/me` | 공개 | 현재 사용자(없으면 null)와 CSRF 토큰, `demoMode`, `mailReady`(메일 등록 여부). CSRF 쿠키 발급 |
| POST | `/api/auth/register` | 공개 | `{email, password, handle, name, agreeTerms: true, agreePrivacy: true, legalVersion}`. 동의가 없으면 400, 버전이 다르면 409 `LEGAL_CHANGED`. 가입 후 로그인. 제한 IP 10/시간·전체 200/시간 |
| POST | `/api/auth/login` | 공개 | `{email, password}`. 실패 문구는 계정 존재와 무관하게 같음. 제한 IP 20·계정 10·전체 600 /15분 |
| POST | `/api/auth/logout` | 공개 | 세션 삭제 |
| POST | `/api/auth/password-reset/request` | 공개 | `{email}` → 가입 여부와 관계없이 `null`. 메일 미설정 503 `MAIL_DISABLED` |
| POST | `/api/auth/password-reset/confirm` | 공개(메일의 토큰) | `{token, password}` → `null`, 모든 세션 종료. 만료·사용한 링크 400 `RESET_INVALID` |
| GET | `/api/me` | 회원 | MY 대시보드: 내 곡(비공개 포함)·커버·챌린지·증명·나에 대한 신고 |
| PATCH | `/api/me/profile` | 회원 | `{name?, bio?}` |
| POST | `/api/me/withdraw` | 로그인 | `{password, confirm: true}` → `null`, 로그아웃. 되돌릴 수 없음(D-46). 운영자·시연 계정 409 |
| GET/POST | `/api/me/notifications` | 회원 | 목록 / 읽음 처리 `{ids?}` |
| GET/PUT | `/api/me/queue` | 회원 | 개인 예약 큐 / 전체 교체 `{songIds, ownerId?}`(공개 곡만, 최대 100, 순서 유지). `ownerId`(화면이 저장하려는 계정)가 세션 회원과 다르면 409 `OWNER_MISMATCH`이고 목록을 바꾸지 않는다(계정 전환 사이 출발한 이전 계정의 저장 차단). `ownerId`는 계정만 확인하고 **요청 순서는 보장하지 않는다**. 서버에는 버전 검사가 없어 마지막에 처리한 PUT이 남는다(여러 탭·기기 포함). 순서는 화면이 같은 탭 안에서만 지킨다: 그 계정의 끝나지 않은 저장이 모두 끝난 뒤 다음 PUT을 보내고(A→B→A 전환 포함), 이전 세션 응답의 내용은 화면에 쓰지 않으며 실패하면 ‘저장되지 않음’ 안내·다시 시도·되돌리기를 보여 준다(P2-03) |
| GET | `/api/me/songs/[id]` | 회원(소유자) | 내 곡 관리: 곡·권리 기록·이 곡 관련 신고. 남의 비공개 곡 404, 남의 공개 곡 403 |
| POST | `/api/me/proofs` | 회원(소유자) | `{songId}` → TEST 증명 기록(곡당 1개, 두 번째 409). 결제·외부 토큰 없음 |
| GET | `/api/users/[handle]` | 공개 | 프로필: 공개 곡·유효 커버·챌린지 |

## 곡·음원
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| GET | `/api/catalog` | 공개 | 홈 화면 캐시 묶음: 곡 **번호 오름차순 최대 1,000곡**(비로그인은 공개 곡만, 로그인하면 공개 곡 + 내 곡(비공개 포함)을 합쳐 1,000곡), 그 곡들의 유효·검토 중 커버, 볼 수 있는 챌린지. 마감 지난 open 챌린지는 이때 closed로 전이 |
| GET | `/api/songs?q&genre&filter&status&number&cursor&limit` | 공개 | 검색: 제목·창작자·장르·대표 가사, 숫자는 곡 번호 접두(“100” → 100, 1000~1009, 10000~10099). `status`(또는 `filter`) = `recruiting`(커버 모집 중, 첫 커버 대기 포함) · `waiting-first`(모집 중 + 유효 커버 0) · `closed`(모집 마감). **모든 조건을 DB에서 적용한 뒤** 곡 번호 오름차순으로 `limit`(1~200, 기본 100)개. 응답 `{songs, covers, challenges, users, page: {nextCursor}}` — `nextCursor`가 있으면 `cursor=그 값`으로 다음 페이지 |
| POST | `/api/songs` | 회원 | multipart 필드(JSON `meta` 없음): 파일 `audio`(필수)·`mr`(필수, 없으면 400 `fields.mr`, D-53), 문자열 `title`·`genre`·`voice`·`bpm`(30~250 또는 빈 값)·`lyrics`·`lyricLine`·`origin`(`ai`·`original`·`licensed`)·`aiTool`·`aiPlan`(origin=ai면 필수)·`licenseNote`(licensed면 필수)·`coverOpen`(`"true"`/`"false"`)·`rightsAgree`(반드시 `"true"`). 파일 30MB, 형식 검증(확장자→MIME→매직바이트→ffprobe). 곡 번호 자동 부여, SHA-256·서버 UTC 시각 기록, 상태 권리 확인 대기(비공개). 동일 해시면 시스템 신고. 제한 20/시간 |
| GET | `/api/songs/hash-check?sha256=` | 회원 | 등록 전 같은 파일 여부(비공개 곡 제목은 숨김) |
| GET | `/api/songs/[id]` | 공개 | 공개 곡 상세(+커버·챌린지). 소유자·운영자는 비공개도 |
| PATCH | `/api/songs/[id]` | 소유자 | `{coverPolicy?, lyrics?, lyricLine?}`. 게시중단 곡 409 |
| POST | `/api/songs/[id]/rights` | 소유자 | 권리 정보 보완 제출(rejected/pending → pending). 확인 완료 곡 409 |
| POST | `/api/songs/[id]/mr` | 소유자 | multipart `mr` — MR 등록·교체. 한 번이라도 권리 확인된 곡(응답 `mrLocked: true`)은 이후 보완 요청·게시중단·복구 상태에서도 409 `MR_LOCKED`, 게시중단 곡 409 `TAKEN_DOWN`. 감사 로그에 이전·새 파일 ID (D-53) |
| GET | `/api/media/[id]` | 공개(접근 검사) | 음원 스트림. 공개 곡이거나 소유자·운영자만(그 외 404). Range 206/416, `nosniff` |

## 커버·챌린지·신고
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| POST | `/api/covers` | 회원 | `{songId, url, challengeId?, note?, agree: true, agreedTerms?}`. **`agree`는 JSON 불리언 `true`만**(누락·`false`·문자열 `"true"`는 400 `fields.agree`, 아무것도 만들지 않음). 서버가 동의 시각·사용자·당시 커버 조건 원문과 SHA-256을 커버에 기록. `agreedTerms`(화면에 보였던 조건)를 보내면 지금 조건과 다를 때 409 `TERMS_CHANGED`. 곡 공개·커버 모집 중이어야, URL은 `validateSnsUrl`(서버는 URL로 요청하지 않음), 같은 영상 409. 챌린지는 존재·곡 일치·open·서버 시각 기준 마감 전 재검증. 제한 30/시간 |
| POST | `/api/challenges` | 회원 | 자기 공개 곡에만. `{songId, title, description?, rewardOffer?, deadlineDate: "YYYY-MM-DD", publish?}` — 마감은 그 날짜 한국시간 23:59:59(필드 이름은 `deadline`이 아니라 `deadlineDate`, 오류는 `fields.deadline`). 응답의 `deadline`은 UTC ISO 시각 |
| GET | `/api/challenges/[id]` | 공개 | 작성 중은 개최자만(그 외 404) |
| PATCH | `/api/challenges/[id]` | 개최자 | 작성 중: 모든 필드 / 모집 중: 설명·마감 연장만 |
| POST | `/api/challenges/[id]/transition` | 개최자 | `{to: open|closed|selected|cancelled, selectedCoverIds?}` — 허용 전이만, 선정은 마감 후·유효 참여작만 |
| POST | `/api/challenges/[id]/reward-confirm` | 개최자 | `{value: boolean}` — 선정 완료 후 ‘당사자 자율 확인’ 표시. 금액·지급 필드 없음 |
| POST | `/api/reports` | 회원 | `{targetType: song|cover, targetId, reason, detail}`. 같은 대상 처리 중 신고 중복 409. 제한 20/시간 |
| POST | `/api/reports/[id]/appeal` | 대상 당사자 | `{text}` — 게시중단에 대한 소명 |

## 운영자 (`/api/admin/*`, 모두 운영자 권한, 감사 로그)

**처리 사유 계약(P2-05)**: 아래 처리는 `reason`을 앞뒤 공백을 뺀 2자 이상으로 보내야 한다. 누락·빈 값·공백·1자는 400 `fields.reason`이고 상태·감사 로그·알림이 바뀌지 않는다. 화면도 같은 기준(2자 미만이면 확정 버튼 꺼짐). 일반 동작 이름이 사유를 대신하지 않는다.
- 사유 필수: 신고 `takedown`·`dismiss`·`restore`(소명 수용)·`uphold`(소명 기각), 권리 `rejected`, 곡·커버 운영자 숨김/해제, 챌린지 취소, 회원 정지·권한 변경
- 예외: 신고 `review`(검토 시작)는 사유 선택(없으면 “검토 시작”으로 기록), 권리 `confirmed`는 사유 선택

**게시물 공개 판단(P2-01)**: 신고 처리 결과와 게시물 공개 여부는 따로 계산한다. 곡은 `운영자 직접 숨김` 또는 `게시중단·소명 중 신고`가 하나라도 있으면 비공개(`taken-down`), 그리고 공개에는 권리 확인 완료도 필요하다. 커버는 `운영자 직접 내림`·`게시중단·소명 중 신고`가 있으면 `removed`, 아니면 `검토 중 신고`가 있으면 `reported`(목소리 수 제외). 신고 처리 응답은 `target: {state, isPublic, blockers[]}`로 아직 공개되지 않는 이유를 돌려준다.
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/admin/overview` | 기본 통계(회원, 공개 곡, 권리 확인 대기, 최근 7일 등록, 커버, 참여 받는 챌린지, 처리할 신고, 게시중단 곡) |
| GET | `/api/admin/reports` | 신고 대기열 |
| POST | `/api/admin/reports/[id]` | `{action: review|takedown|dismiss|restore|uphold, reason}` → 신고 + `target`. 동시 처리는 대상 행 잠금으로 직렬화. 잠근 뒤 다시 읽은 신고 상태에서 그 처리가 허용되지 않으면(다른 처리가 먼저 끝난 경우 대부분) 409 `INVALID_TRANSITION`, 조건부 갱신이 0건이면 409 `STALE`(잠금 덕분에 정상 경로에서는 드묾) — 둘 다 “새로고침 후 다시”로 다룬다 |
| GET | `/api/admin/songs?rights=` | 곡 목록(권리 상태 필터). 각 곡 `sanctions: {adminHidden, openTakedowns}` |
| POST | `/api/admin/songs/[id]/rights` | `{to: confirmed|rejected, reason, mrId?}` (rejected는 사유 2자 이상). confirmed는 운영자가 들어 본 MR의 파일 ID `mrId`(곡 응답 `mrUrl`의 마지막 부분)가 필수(누락 400 `fields.mrId`), 지금 MR과 다르면 409 `MR_CHANGED`, MR이 없으면 409 `MR_REQUIRED`. 확인하면 MR이 영구 고정된다 (D-53) |
| POST | `/api/admin/songs/[id]/moderation` | `{to: active|taken-down, reason}` — **운영자 직접 숨김**을 켜고 끈다. 신고로 내려간 곡을 이것으로 풀 수 없다(409 `NO_CHANGE`). 응답 `moderation: {isPublic, blockers}` |
| GET | `/api/admin/covers` / POST `/api/admin/covers/[id]` | 커버 목록(각 커버 `record: {adminRemoved, consent: agreed|legacy-unknown, consentAt, consentTerms}`) / `{to: valid|removed, reason}` — 운영자 직접 내림 켜고 끄기 |
| GET | `/api/admin/challenges` / POST `/api/admin/challenges/[id]/cancel` | 챌린지 목록 / 운영자 취소 `{reason}` |
| GET | `/api/admin/users?q` / PATCH `/api/admin/users/[id]` | 회원 목록 / `{status?: ACTIVE|SUSPENDED, role?: USER|ADMIN, reason}` — 정지·권한 변경 시 세션 전부 삭제, 자기 자신 변경 금지(409 `SELF`) |
| GET | `/api/admin/logs` | 감사 로그(append-only) |

## 상태 확인
| GET | `/api/health` | 공개 | `{status, database, storage, buildId}`. DB나 업로드 저장소가 안 되면 **503**(`ok:false`, `status:"degraded"`) |
|---|---|---|---|

## 오류 코드(주요)
`BAD_REQUEST`·검증 실패(400, `fields` 포함) · `UNAUTHORIZED`(401) · `FORBIDDEN`·`CSRF`·`SUSPENDED`(403) · `NOT_FOUND`(404) · 409: `CONFLICT`(같은 영상 등) `EXISTS` `COVER_CLOSED` `SONG_NOT_PUBLIC` `CHALLENGE_CLOSED` `INVALID_TRANSITION` `NOT_SELECTED` `TAKEN_DOWN` `ALREADY_CONFIRMED` `NOT_APPEALABLE` `FINAL` `NO_CHANGE` `STALE` `SELF` `OWNER_MISMATCH` `TERMS_CHANGED` · `LENGTH_REQUIRED`(411) · `TOO_LARGE`(413) · `UNSUPPORTED_MEDIA_TYPE`(415) · `RANGE`(416) · `RATE_LIMITED`(429) · `INTERNAL`(500)

## 실행 가능한 예시 (검사용 서버 기준, `tests/api/contract-examples.spec.ts`가 같은 요청을 보낸다)
```bash
B=http://127.0.0.1:3100; J=$(mktemp)                         # 쿠키 저장 파일(값을 출력하지 않는다)
T=$(curl -s -c $J $B/api/auth/me | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.csrfToken')
H=(-b $J -c $J -H "x-csrf-token: $T" -H "origin: $B")
curl -s "${H[@]}" -H 'content-type: application/json' $B/api/auth/register \
  -d '{"email":"ex1@example.test","password":"Example-pass-2026","handle":"ex_user1","name":"예시"}'
# 곡 등록(multipart 필드 그대로)
curl -s "${H[@]}" $B/api/songs -F audio=@demo/media/tone-1001.mp3 -F mr=@demo/media/tone-1002.mp3 -F title=예시곡 -F genre=발라드 \
  -F lyrics='예시 가사' -F origin=original -F coverOpen=true -F rightsAgree=true
# 챌린지(권리 확인된 자기 곡에만): deadlineDate
curl -s "${H[@]}" -H 'content-type: application/json' $B/api/challenges \
  -d '{"songId":"<곡 id>","title":"예시 챌린지","deadlineDate":"2027-01-31","publish":true}'
# 커버: agree는 불리언 true
curl -s "${H[@]}" -H 'content-type: application/json' $B/api/covers \
  -d '{"songId":"<공개 곡 id>","url":"https://youtu.be/AbCdEfGhIjK","agree":true}'
```
