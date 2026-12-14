# API — SINGIT 서버 API (Phase 2)

모든 경로는 `src/app/api/**/route.ts`, 공통 처리는 `src/server/http.ts`의 `api()` 래퍼, 업무 규칙은 `src/server/services/*`.

## 공통 규칙
- **응답 형식**: 성공 `{"ok":true,"data":…}`, 실패 `{"ok":false,"error":{"code","message","fields?","requestId"}}`. `message`는 화면에 그대로 보여 줄 수 있는 한국어 문장. 500은 내부 내용 없이 `requestId`만.
- **헤더**: 모든 API 응답 `Cache-Control: no-store`, `x-request-id`. 429는 `Retry-After`.
- **인증**: 세션 쿠키 `singit_session`(HttpOnly, SameSite=Lax). 표의 권한 — 공개 / 회원(비로그인 401, 정지 계정 401) / 운영자(비로그인 401, 회원 403).
- **CSRF**: GET 외 모든 요청은 `x-csrf-token` 헤더(= 쿠키 `singit_csrf`, `/api/auth/me`가 발급) 필수, `Origin`이 Host와 같아야 함, `Sec-Fetch-Site: cross-site` 거부 → 403 `CSRF`.
- **본문**: JSON은 `Content-Type: application/json`만(아니면 415), 64KB 이하(413). 업로드는 `multipart/form-data`.
- **입력 검증**: zod. 잘못된 필드는 400 `BAD_REQUEST` + `fields: {필드: 문장}`.
- **보이지 않는 대상은 404**: 비공개·게시중단 곡, 남의 작성 중 챌린지는 존재 여부를 드러내지 않는다.

## 인증·계정
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| GET | `/api/auth/me` | 공개 | 현재 사용자(없으면 null)와 CSRF 토큰. CSRF 쿠키 발급 |
| POST | `/api/auth/register` | 공개 | `{email, password, handle, name}`. 가입 후 로그인. 제한 IP 10/시간·전체 200/시간 |
| POST | `/api/auth/login` | 공개 | `{email, password}`. 실패 문구는 계정 존재와 무관하게 같음. 제한 IP 20·계정 10·전체 600 /15분 |
| POST | `/api/auth/logout` | 공개 | 세션 삭제 |
| GET | `/api/me` | 회원 | MY 대시보드: 내 곡(비공개 포함)·커버·챌린지·증명·나에 대한 신고 |
| PATCH | `/api/me/profile` | 회원 | `{name?, bio?}` |
| GET/POST | `/api/me/notifications` | 회원 | 목록 / 읽음 처리 `{ids?}` |
| GET/PUT | `/api/me/queue` | 회원 | 개인 예약 큐 / 전체 교체 `{songIds}`(공개 곡만, 최대 50) |
| GET | `/api/me/songs/[id]` | 회원(소유자) | 내 곡 관리: 곡·권리 기록·이 곡 관련 신고. 남의 비공개 곡 404, 남의 공개 곡 403 |
| POST | `/api/me/proofs` | 회원(소유자) | `{songId}` → TEST 증명 기록(곡당 1개, 두 번째 409). 결제·외부 토큰 없음 |
| GET | `/api/users/[handle]` | 공개 | 프로필: 공개 곡·유효 커버·챌린지 |

## 곡·음원
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| GET | `/api/catalog` | 공개 | 홈·탐색 묶음(공개 곡, 유효 커버, 공개 챌린지). 마감 지난 open 챌린지는 이때 closed로 전이 |
| GET | `/api/songs?q&genre&limit` | 공개 | 검색: 제목·창작자·장르·대표 가사, 숫자는 곡 번호 접두(“100” → 100, 1000~1009, 10000~10099) |
| POST | `/api/songs` | 회원 | multipart: `audio`(필수), `mr`(선택), `meta`(JSON: 제목·장르·목소리·BPM·가사·권리 정보·커버 정책·동의). 파일 30MB, 형식 검증(확장자→MIME→매직바이트→ffprobe). 곡 번호 자동 부여, SHA-256·서버 UTC 시각 기록, 상태 권리 확인 대기(비공개). 동일 해시면 시스템 신고. 제한 20/시간 |
| GET | `/api/songs/hash-check?sha256=` | 회원 | 등록 전 같은 파일 여부(비공개 곡 제목은 숨김) |
| GET | `/api/songs/[id]` | 공개 | 공개 곡 상세(+커버·챌린지). 소유자·운영자는 비공개도 |
| PATCH | `/api/songs/[id]` | 소유자 | `{coverPolicy?, lyrics?, lyricLine?}`. 게시중단 곡 409 |
| POST | `/api/songs/[id]/rights` | 소유자 | 권리 정보 보완 제출(rejected/pending → pending). 확인 완료 곡 409 |
| POST | `/api/songs/[id]/mr` | 소유자 | multipart `mr` — MR 등록·교체 |
| GET | `/api/media/[id]` | 공개(접근 검사) | 음원 스트림. 공개 곡이거나 소유자·운영자만(그 외 404). Range 206/416, `nosniff` |

## 커버·챌린지·신고
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| POST | `/api/covers` | 회원 | `{songId, url, challengeId?, note?, agree}`. 곡 공개·커버 모집 중이어야, URL은 `validateSnsUrl`(서버는 URL로 요청하지 않음), 같은 영상 409. 챌린지는 존재·곡 일치·open·서버 시각 기준 마감 전 재검증. 제한 30/시간 |
| POST | `/api/challenges` | 회원 | 자기 공개 곡에만. `{songId, title, description, rewardOffer?, deadline(YYYY-MM-DD, 한국시간 23:59), publish}` |
| GET | `/api/challenges/[id]` | 공개 | 작성 중은 개최자만(그 외 404) |
| PATCH | `/api/challenges/[id]` | 개최자 | 작성 중: 모든 필드 / 모집 중: 설명·마감 연장만 |
| POST | `/api/challenges/[id]/transition` | 개최자 | `{to: open|closed|selected|cancelled, selectedCoverIds?}` — 허용 전이만, 선정은 마감 후·유효 참여작만 |
| POST | `/api/challenges/[id]/reward-confirm` | 개최자 | `{value: boolean}` — 선정 완료 후 ‘당사자 자율 확인’ 표시. 금액·지급 필드 없음 |
| POST | `/api/reports` | 회원 | `{targetType: song|cover, targetId, reason, detail}`. 같은 대상 처리 중 신고 중복 409. 제한 20/시간 |
| POST | `/api/reports/[id]/appeal` | 대상 당사자 | `{text}` — 게시중단에 대한 소명 |

## 운영자 (`/api/admin/*`, 모두 운영자 권한, 처리는 사유 필수·감사 로그)
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/admin/overview` | 기본 통계(회원, 공개 곡, 권리 확인 대기, 최근 7일 등록, 커버, 참여 받는 챌린지, 처리할 신고, 게시중단 곡) |
| GET | `/api/admin/reports` | 신고 대기열 |
| POST | `/api/admin/reports/[id]` | `{action: review|takedown|dismiss|restore|uphold, reason}` |
| GET | `/api/admin/songs?rights=` | 곡 목록(권리 상태 필터) |
| POST | `/api/admin/songs/[id]/rights` | `{to: confirmed|rejected, reason}` (rejected는 사유 필수) |
| POST | `/api/admin/songs/[id]/moderation` | `{to: active|taken-down, reason}` — 게시중단·복구 |
| GET | `/api/admin/covers` / POST `/api/admin/covers/[id]` | 커버 목록 / `{to: valid|removed, reason}` |
| GET | `/api/admin/challenges` / POST `/api/admin/challenges/[id]/cancel` | 챌린지 목록 / 운영자 취소 `{reason}` |
| GET | `/api/admin/users?q` / PATCH `/api/admin/users/[id]` | 회원 목록 / `{status?: ACTIVE|SUSPENDED, role?: USER|ADMIN, reason}` — 정지·권한 변경 시 세션 전부 삭제, 자기 자신 변경 금지(409 `SELF`) |
| GET | `/api/admin/logs` | 감사 로그(append-only) |

## 상태 확인
| GET | `/api/health` | 공개 | `{status, database, buildId}` — 제공 중인 빌드 ID 확인용 |
|---|---|---|---|

## 오류 코드(주요)
`BAD_REQUEST`·검증 실패(400, `fields` 포함) · `UNAUTHORIZED`(401) · `FORBIDDEN`·`CSRF`·`SUSPENDED`(403) · `NOT_FOUND`(404) · 409: `CONFLICT`(같은 영상 등) `EXISTS` `COVER_CLOSED` `SONG_NOT_PUBLIC` `CHALLENGE_CLOSED` `INVALID_TRANSITION` `NOT_SELECTED` `TAKEN_DOWN` `ALREADY_CONFIRMED` `NOT_APPEALABLE` `FINAL` `NO_CHANGE` `STALE` `SELF` · `LENGTH_REQUIRED`(411) · `TOO_LARGE`(413) · `UNSUPPORTED_MEDIA_TYPE`(415) · `RANGE`(416) · `RATE_LIMITED`(429) · `INTERNAL`(500)
