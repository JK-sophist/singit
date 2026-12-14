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

적용: `bash scripts/db.sh migrate`(개발 DB) / `migrate-test`(검사 DB). `start.sh`·`test.sh`가 자동 실행한다.
**스키마 변경은 새 마이그레이션으로만** 한다. 기존 마이그레이션 수정·삭제, `migrate reset`(데이터 삭제)은 하지 않는다.

## 테이블
| 모델 | 역할 | 핵심 필드·제약 |
|---|---|---|
| `User` | 회원 | `email`·`handle` 고유, `passwordHash`(scrypt, 시연 계정 외 필수), `role` USER/ADMIN, `status` ACTIVE/SUSPENDED, `isDemo` |
| `Session` | 로그인 세션 | `tokenHash`(토큰의 SHA-256, 원문 저장 안 함) 고유, `expiresAt`. 회원 삭제 시 함께 삭제 |
| `MediaFile` | 업로드 파일 | `kind` original/mr, `storageKey` 고유(서버 생성), `mime`·`format`·`sizeBytes`·`durationMs`(ffprobe), `sha256`(색인), `originalName`(표시용 정제값) |
| `Song` | 원곡 | `number` 자동 증가 고유(곡 번호), `rightsStatus` pending/confirmed/rejected, `moderationStatus` active/taken-down, `coverPolicy` open/closed, 권리 진술(`origin`·`aiTool`·`aiPlan`·`licenseNote`·`coverTerms`), `sha256`·`registeredAt`·`clock`(server/demo-fixture), `duplicateOfId`(같은 해시의 먼저 등록된 곡), `audioId`/`mrId` |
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
- 목소리 수 = 공개 곡의 `status = valid` 커버 수.
- 참여 가능 챌린지 = `status = open` AND `deadline > 서버 현재 시각`. 마감이 지난 open은 조회 시 closed로 전이(감사 로그 기록).

## 시연 데이터
- `bash scripts/db.sh seed-demo`(`scripts/seed-demo.ts`): 시연 회원 9명(운영자 1 포함), 곡 12, 커버 19, 챌린지 5, 신고(원천: `src/lib/demo/fixtures.ts` — 운영 화면 코드는 이 파일을 읽지 않고, 시드만 사용). 모두 `isDemo=true`, 곡 시각은 `clock=demo-fixture`.
- 이미 있으면 건너뛴다(덮어쓰지 않음). 화면의 DEMO 표시는 `SINGIT_DEMO_MODE=true`일 때.
- 시연 계정 비밀번호는 `.env`의 `SINGIT_DEMO_PASSWORD`.
- 운영자 계정 만들기: `bash scripts/admin.sh`(서버 콘솔 전용, API 없음).

## 백업
자동 백업은 아직 없다. 수동: `docker exec singit-postgres pg_dump -U singit singit > backup.sql`(+ `var/uploads` 복사).
