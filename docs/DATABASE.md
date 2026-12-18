# DATABASE — 데이터 저장 구조 (Phase 2)

- **DB**: PostgreSQL 17 (docker compose 서비스 `db`, 컨테이너 `singit-postgres`, `127.0.0.1:${SINGIT_DB_PORT:-55432}`에만 바인딩). 데이터는 이름 있는 볼륨에 남아 컨테이너·서버를 다시 시작해도 유지된다.
  - 개발·운영 DB `singit`, 검사용 DB `singit_test`(E2E가 매번 비우고 시연 데이터를 다시 넣음. 이름이 `_test`로 끝나지 않으면 초기화 스크립트가 거부).
- **ORM**: Prisma 7 (`prisma/schema.prisma`, 생성 클라이언트 `src/generated/prisma` — 커밋하지 않음), 드라이버 어댑터 `@prisma/adapter-pg`.
- **시각**: `timestamp(3)`(시간대 없음)에 **UTC**를 저장한다. 화면 표시는 한국시간으로 변환. 테스트가 DB에 직접 시각을 쓸 때도 UTC 문자열로(`tests/support/db.ts`).
- **파일**: DB에는 메타데이터만. 음원은 `STORAGE_LOCAL_DIR`(기본 `var/uploads`, 검사 `var/uploads-test`) 아래 `audio|mr/xx/UUID.확장자`.

## 마이그레이션
| 이름 | 내용 |
|---|---|
| `20261214135135_init` | 전체 테이블·열거형·색인, `AuditLog` UPDATE/DELETE 금지 트리거 |
| `20261214135612_song_audio_optional` | 시연 곡처럼 음원 레코드가 없는 곡 허용(`Song.audioId` 선택) |
| `20261214140836_cover_video_key` | 같은 영상 판정용 `Cover.videoKey`, `(songId, videoKey)` 고유 |
| `20261215010000_moderation_sources` | (검수 P2-01) `Song.adminHidden`, `Cover.adminRemoved`. 기존 데이터: 신고 근거 없이 내려간 곡·커버는 운영자 숨김/내림으로 표시. 게시중단·소명 중 신고가 남았는데 공개 상태인 곡·커버는 비공개로, 검토 중 신고가 있는 유효 커버는 신고 검토 중으로 **더 엄격한 쪽으로만** 정정하고 정정마다 감사 로그(행위자 ‘시스템’, `meta.migration`)를 남긴다. 공개로 바꾸는 정정은 하지 않는다 |
| `20261215010100_cover_consent` | (검수 P2-02) 열거형 `CoverConsent`(agreed / legacy-unknown), `Cover.consent`(기본값 없음)·`consentAt`·`consentTerms`·`consentTermsSha256`. 기존 커버는 모두 `legacy-unknown`이고 시각·조건은 비움(등록 시각으로 꾸며 넣지 않음). CHECK: `agreed`면 시각·조건·해시 필수 |

적용: `bash scripts/db.sh migrate`(개발 DB) / `migrate-test`(검사 DB). `start.sh`·`test.sh`가 자동 실행한다.
**스키마 변경은 새 마이그레이션으로만** 한다. 기존 마이그레이션 수정·삭제, `migrate reset`(데이터 삭제)은 하지 않는다.

## 테이블
| 모델 | 역할 | 핵심 필드·제약 |
|---|---|---|
| `User` | 회원 | `email`·`handle` 고유, `passwordHash`(scrypt, 시연 계정 외 필수), `role` USER/ADMIN, `status` ACTIVE/SUSPENDED, `isDemo` |
| `Session` | 로그인 세션 | `tokenHash`(토큰의 SHA-256, 원문 저장 안 함) 고유, `expiresAt`. 회원 삭제 시 함께 삭제 |
| `MediaFile` | 업로드 파일 | `kind` original/mr, `storageKey` 고유(서버 생성), `mime`·`format`·`sizeBytes`·`durationMs`(ffprobe), `sha256`(색인), `originalName`(표시용 정제값) |
| `Song` | 원곡 | `number` 자동 증가 고유(곡 번호), `rightsStatus` pending/confirmed/rejected, `moderationStatus` active/taken-down, `coverPolicy` open/closed, 권리 진술(`origin`·`aiTool`·`aiPlan`·`licenseNote`·`coverTerms`), `sha256`·`registeredAt`·`clock`(server/demo-fixture), `duplicateOfId`(같은 해시의 먼저 등록된 곡), `audioId`/`mrId`, `mrLockedAt`(처음 권리 확인 시각, 있으면 MR 영구 고정). CHECK `Song_confirmed_has_mr_check`: confirmed면 `mrId` 필수 (D-53) |
| `Cover` | SNS 커버 링크 | `url`(표준 주소), `videoKey`, `platform`, `status` valid/reported/removed, `challengeId`(참여한 챌린지), `selected`. `(songId, videoKey)` 고유 |
| `Challenge` | 커버 챌린지 | `status` draft/open/closed/selected/cancelled, `deadline`(UTC, 고른 날짜의 한국시간 23:59), `rewardOffer`(창작자 제안 문장), `rewardConfirmedByParties`(당사자 자율 확인 표시). **금액·결제·정산 필드 없음** |
| `Report` | 신고 | 대상 `song`/`cover`, `reason`, `status` received/reviewing/taken-down/dismissed/appealed/restored, `origin` user/system(동일 해시 자동 경고), `appealText`·`appealedAt` |
| `Notification` | 알림 | `kind`, `text`, `href`, `readAt` |
| `QueueItem` | 개인 예약 큐 | `(userId, songId)` 기본키, `position` |
| `ProofRecord` | 등록 증명 기록 | `isTest`(항상 true), 곡 `sha256`·`registeredAt` 사본. 결제·외부 타임스탬프 토큰 필드 없음 |
| `AuditLog` | 감사 로그 | 행위자 ID·표시명·역할, `action`, 대상, 이전·이후 상태, 사유, 시각. **트리거로 UPDATE·DELETE 거부**(append-only) |
| `RateLimitBucket` | 요청 제한 카운터 | `(key, windowStart)` 고유, `count`. 이틀 지난 창은 가끔 정리 |

## 공개 판단
- 공개 곡 = `rightsStatus = confirmed` AND `moderationStatus = active` (서버 `services/common.ts`, 화면 `isPublic`과 같은 규칙).
- `moderationStatus`·`Cover.status`는 **파생 값**이다(P2-01). 제재 원인(곡: `adminHidden`, 상태가 taken-down·appealed인 신고 / 커버: `adminRemoved`, 같은 신고, reviewing 신고)에서 `src/server/services/moderation.ts`가 같은 트랜잭션 안에서 다시 계산하고, 바뀌면 감사 로그 `song.moderate`/`cover.moderate`를 남긴다. 계산 전 `SELECT … FOR UPDATE`로 대상 행을 잠가 동시 처리를 직렬화한다.
- 커버 동의 기록: `consent = agreed`면 `consentAt`(서버 UTC)·`consentTerms`(당시 곡의 커버 조건 원문)·`consentTermsSha256`. 사용자는 `singerId`.
- 목소리 수 = 공개 곡의 `status = valid` 커버 수.
- 참여 가능 챌린지 = `status = open` AND `deadline > 서버 현재 시각`. 마감이 지난 open은 조회 시 closed로 전이(감사 로그 기록).

## 시연 데이터
- `bash scripts/db.sh seed-demo`(`scripts/seed-demo.ts`): 시연 회원 9명(운영자 1 포함), 곡 12, 커버 19, 챌린지 5, 신고(원천: `src/lib/demo/fixtures.ts` — 운영 화면 코드는 이 파일을 읽지 않고, 시드만 사용). 모두 `isDemo=true`, 곡 시각은 `clock=demo-fixture`.
- 이미 있으면 건너뛴다(덮어쓰지 않음). 화면의 DEMO 표시는 `SINGIT_DEMO_MODE=true`일 때.
- 시연 계정 비밀번호는 `.env`의 `SINGIT_DEMO_PASSWORD`.
- 운영자 계정 만들기: `bash scripts/admin.sh`(서버 콘솔 전용, API 없음).

## 백업
자동 백업은 아직 없다. 수동: `docker exec singit-postgres pg_dump -U singit singit > backup.sql`(+ `var/uploads` 복사).

## 2026-12-17 탈퇴·비밀번호 재설정 (`20261217010000_withdrawal_password_reset`)
- `UserStatus`에 `WITHDRAWN`, `User.withdrawnAt` 추가. 탈퇴한 행은 이름 ‘탈퇴한 회원’, 이메일 `<id>@withdrawn.invalid`, 아이디 `withdrawn_…`, 비밀번호 null.
- `Consent`(`20261217020000_signup_consent`): 가입 동의. 문서(terms·privacy), 버전, 문구 SHA-256, 시각. 기존 회원의 행은 만들지 않는다.
- `PasswordReset`: 토큰의 SHA-256, 만료 시각. 기존 데이터는 바꾸지 않는다.

## 2026-12-18 MR 영구 고정 (`20261218010000_mr_lock`, D-53)
- `Song.mrLockedAt` 추가: 처음 권리 확인된 시각. 있으면 이후 권리 상태와 상관없이 MR을 바꿀 수 없다. 기존 곡은 감사 로그의 첫 `rights.confirm` 시각(지금 confirmed인데 기록이 없으면 마이그레이션 시각)으로 채운다.
- CHECK `Song_confirmed_has_mr_check`: `rightsStatus = confirmed`면 `mrId` 필수. 확인 대기·보완 요청 곡은 MR 없이 둘 수 있다.
- 한 트랜잭션이며, MR 없이 확인된 곡이 있으면 아무것도 바꾸지 않고 멈춘다. 옛 시드가 든 DB는 먼저 `npx tsx scripts/demo-mr-backfill.ts --apply`(대상 DB·저장소는 `DATABASE_URL`·`STORAGE_LOCAL_DIR`로 함께 지정)로 시연 곡을 보완하고, 실패 기록은 `npx prisma migrate resolve --rolled-back 20261218010000_mr_lock`로 푼 뒤 다시 적용한다.
