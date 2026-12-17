# SECURITY — 보안 설계와 적용 상태 (Phase 2)

Phase 2부터 모든 규칙은 **서버가 최종 판단**한다. 브라우저 검사는 빠른 안내용이며 서버는 같은 규칙(`src/lib/domain.ts` 공용 함수)을 서버 시각·세션 기준으로 다시 적용한다. 검증 테스트는 `tests/api/security.spec.ts`, `tests/unit/server.spec.ts`, `tests/unit/rate-limit.spec.ts`.

| 요구사항 | 구현 | 위치 | 검증 |
|---|---|---|---|
| 서버 측 입력값 검증 | 모든 API 입력을 zod 스키마로 검사(길이·형식·열거값), 필드별 오류 반환. JSON 본문은 `application/json`만(415), 64KB 상한(413) | `src/server/http.ts` `readJson`·`parseWith`, 각 `services/*` 스키마 | API: 회원가입 필드 오류, 415/413, 검색어 길이·장르 |
| 파일 확장자·MIME·실제 형식 | 확장자 허용 목록(mp3/wav/m4a/flac/ogg) → MIME이 확장자와 맞는지 → 앞부분 매직바이트 → `ffprobe`(오디오 트랙 존재, 영상 트랙 금지, 컨테이너가 확장자와 일치, 1초~20분) | `src/server/audio-check.ts` | 단위: 확장자만 바꾼 HTML, WAV→.mp3, 영상, 0.3초 / API: 400 |
| 파일 크기 제한 | 파일당 30MB(413). 요청 본문은 `Content-Length` 필수(411), 2×30MB+256KB 초과 시 읽기 전에 413 | `src/app/api/songs/route.ts`, `audio-check.ts` | 단위·API: 61MB 요청 413 |
| 업로드 경로 조작 방지 | 사용자 파일명은 저장에 쓰지 않음. 저장 키는 서버가 만든 `audio|mr/xx/UUID.확장자`만 허용(정규식), 저장소 밖으로 나가는 경로 거부, 임시 파일→rename 원자적 저장(권한 640). ffprobe는 `mkdtemp` 임시 파일 + `execFile`(셸 없음, `--` 구분, 15초 제한) | `src/server/storage.ts`, `audio-check.ts` | 단위: `../` 등 6종 거부 / API: `../../../../tmp/evil.mp3` 업로드 후 저장소 파일 형식 확인 |
| SQL Injection | Prisma 쿼리 빌더(매개변수 바인딩)만 사용. 직접 SQL은 태그드 템플릿(`$queryRaw\`…${v}\``)으로 바인딩. 문자열 연결 SQL 없음(검사용 DB 초기화의 고정 문 제외) | `src/server/**` | API: `' OR 1=1 --`, `DROP TABLE` 검색어 → 0건 |
| XSS | React 이스케이프, `dangerouslySetInnerHTML` 없음. 이름·제목 등에 꺾쇠·제어문자 거부. CSP `default-src 'self'; object-src 'none'; frame-ancestors 'none'`(스크립트는 Next.js 공식 ‘논스 없이’ 방식의 `'unsafe-inline'`), `X-Content-Type-Options: nosniff`, 음원 응답 `nosniff`·CORP same-origin | `next.config.ts`, `src/server/users.ts` | API: 헤더 확인, `<script>` 이름 400 / E2E: CSP 위반 콘솔 오류 0 |
| CSRF | 모든 POST/PUT/PATCH/DELETE: 쿠키 `singit_csrf`(SameSite=Strict)와 헤더 `x-csrf-token` 일치(이중 제출) + `Origin` 호스트 일치 + `Sec-Fetch-Site: cross-site` 거부. 세션 쿠키 SameSite=Lax | `src/server/session.ts` `checkCsrf`, `http.ts` | API: 헤더 없음·불일치·외부 Origin·cross-site 모두 403 |
| 사용자별 리소스 접근권한 | 세션 사용자 기준: 비공개 곡·음원은 소유자·운영자만(그 외 404), 남의 곡 수정 403/404, 소유자 전용 `/api/me/songs/[id]`, 챌린지 수정·전이는 개최자만, 작성 중 챌린지는 남에게 404, 소명은 대상 당사자만, 증명서는 소유자만 | `services/common.ts` `canSeeSong`, `services/*` `ownSong`·`loadOwned` | API: IDOR 시나리오 14개 요청 |
| 인증·업로드 Rate Limit | DB 카운터(고정 창, 재시작·다중 프로세스 공통). 로그인: IP 20/15분, 계정 10/15분, 전체 600/15분. 가입: IP 10/시간, 전체 200/시간. 업로드 20/시간, 커버 30/시간, 신고 20/시간, 기타 쓰기 300/시간(계정별). 초과 시 429 + `Retry-After` | `src/server/rate-limit.ts` | 단위(운영 숫자): 계정 10회 후 429 / API: 엔드포인트 429 |
| 비밀번호 안전한 저장 | scrypt(N=2^15, r=8, p=1, 64바이트) + 16바이트 무작위 솔트, `timingSafeEqual`. 없는 계정도 같은 시간 소모. 10~128자, 아이디·이메일 앞부분 포함 금지. 로그인 실패는 계정 존재와 무관하게 같은 문구 | `src/server/password.ts`, `users.ts` | 단위: 평문 없음·솔트 / API: DB 해시 형식, 같은 실패 문구 |
| 세션 | 32바이트 무작위 토큰을 HttpOnly 쿠키로, DB에는 SHA-256만 저장. 30일 만료, 정지 계정·만료 세션은 읽을 때 삭제. 운영자가 정지·권한 변경하면 그 사용자의 세션 전부 삭제 | `src/server/session.ts`, `services/admin.ts` | API: 쿠키 속성, DB에 토큰 원문 없음, 정지 즉시 401 |
| 개인정보·인증정보 로그 노출 방지 | 구조화 로그에서 password·token·secret·cookie·authorization·session·csrf 키는 `[redacted]`, 이메일은 앞 두 글자만. 500 오류는 내부 내용을 숨기고 요청 ID만 반환. 환경변수 오류는 키 이름만 출력 | `src/server/log.ts`, `http.ts`, `env.ts` | 단위: redact / 실행 로그 확인 |
| 비밀키·접속정보 Git 커밋 금지 | `.env*` 무시(`.env.example`만 커밋). `setup.sh`가 DB 비밀번호·시연 비밀번호를 무작위로 만들어 `.env`(권한 600)에 기록. 코드에 기본 비밀번호 없음. docker compose는 `${SINGIT_DB_PASSWORD:?}` 필수 | `.gitignore`, `scripts/setup.sh`, `docker-compose.yml` | 커밋 전 스테이징 검사 |
| 관리자 API 접근제어 | `/api/admin/*`는 `auth: "admin"`(비로그인 401, 일반 회원 403). 운영자 자신의 권한·상태 변경 금지. 모든 처리에 사유 필수, 감사 로그 기록. 운영자 생성은 서버 콘솔 `scripts/admin.sh`로만 | `src/server/http.ts`, `src/app/api/admin/**` | API: 7개 엔드포인트 × 3역할 |
| 외부 SNS 링크 검증·SSRF 방지 | `validateSnsUrl`: HTTPS, 허용 호스트(YouTube·Instagram·TikTok), 사용자정보·포트·IP·내부 호스트 거부, 플랫폼별 ‘영상 하나’ 경로만, 표준 주소로 정리. **서버는 사용자 URL로 요청하지 않는다**(미리보기·존재 확인 없음). 같은 영상 판단은 `videoKey`(youtu.be = watch?v=) | `src/lib/domain.ts`, `services/covers.ts` | 단위: 9종 거부, 같은 영상 키 / API: 내부 주소 400, 같은 영상 409 |
| 감사 로그 | append-only `AuditLog`. DB 트리거가 UPDATE·DELETE를 막는다(TRUNCATE는 검사용 DB 초기화용). 행위자 ID·표시명·역할, 대상, 이전·이후 상태, 사유 | `prisma/migrations/*_init`, `src/server/audit.ts` | API: DB에서 UPDATE/DELETE 거부 |
| 외부 링크 | `target=_blank rel="noopener noreferrer nofollow ugc"`, `referrerPolicy=no-referrer`, 렌더 직전 재검증 | `src/components/CoverVideoLink.tsx` | E2E A05 |
| 보안 헤더 | CSP, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`(카메라·마이크·위치·결제 끔). API는 `Cache-Control: no-store`, `x-request-id` | `next.config.ts`, `http.ts` | API |
| 오디오 | 자동재생 없음(`play()`는 사용자 조작에서만). 음원은 접근 검사가 있는 `/api/media/[id]`로만(정적 공개 경로 없음), Range 지원 | `src/lib/audio.ts`, `src/app/api/media` | E2E·API |

## 알려진 한계 (숨기지 않음)
- **IP 기준 제한의 신뢰도**: Next.js 16 라우트 핸들러는 소켓 주소를 주지 않는다. IP는 `X-Forwarded-For`의 마지막 값을 쓰는데, 프록시 없이 직접 노출하면 클라이언트가 이 헤더를 꾸며 IP 제한을 피할 수 있다. 그래서 IP 제한은 항상 **계정 제한·전체 제한과 함께** 건다. 공개 배포 시에는 헤더를 덮어쓰는 신뢰 프록시 뒤에 둬야 한다.
- **CSP `script-src 'unsafe-inline'`**: 정적 생성(cacheComponents)과 nonce가 맞지 않아 Next.js 공식 안내의 ‘논스 없이’ 방식을 썼다. 외부 스크립트 출처는 허용하지 않는다.
- **HTTP 운영**: 같은 네트워크 확인용으로 `0.0.0.0:3000` http로 실행한다(D-13). 쿠키 `Secure`는 요청이 https일 때 자동으로 붙는다(`COOKIE_SECURE=auto`). 인터넷 공개 배포는 별도 승인.
- **업로드 바이러스 검사·음원 지문**: 없음(형식 검증만). 도입은 비용·정확도 검토 후 결정.
- **로그 보관·전송**: 표준 출력 JSON 한 줄. 수집·보관 기간 정책은 배포 전 결정.
- 공급망: 정확한 버전 고정, `npm audit` 0건(2026-12-14, `effect` 3.22.6 고정 override).

## Phase 3 추가 (2026-12-17)
- **전체 라우트 자동 점검**(`tests/api/coverage.spec.ts`): 소스의 모든 API 라우트를 찾아 CSRF 403, 비로그인 401, 일반 회원의 운영자 API 403, 잘못된 입력에 500·내부 정보 노출 없음을 확인한다. 공개 라우트는 목록에 이유와 함께 적어야 통과하므로 새 라우트의 보호 누락이 드러난다.
- **IP 제한 우회**: 실증 구성에서는 Caddy가 X-Forwarded-For를 실제 접속 주소로 바꾼다. 요청마다 헤더를 바꿔도 429가 되는 것을 확인했다. 프록시 없이 앱을 직접 노출하는 경우(개발용 `0.0.0.0:3000`)의 한계는 위와 같다.
- 요청 제한은 고정 창이라 창 경계 앞뒤로는 짧은 시간에 최대 두 배까지 허용된다.
- 만료 세션은 로그인이 일어날 때 정리한다. `X-Powered-By` 제거.
- 실증 이미지: 일반 사용자 실행, 커널 권한 제거, 비밀값·문서·업로드 미포함, DB·앱 포트 비공개.
- **남은 것**: 개발 서버는 DB 소유자 계정을 쓴다(실증 구성은 권한을 줄인 `singit_app`, D-49). 이미지 취약점 검사, 외부 모의해킹은 하지 않았다. 실증 백업 암호화는 열쇠를 만들어야 켜진다(D-50).

## 탈퇴·비밀번호 재설정 (2026-12-17)
- 재설정 토큰: 무작위 32바이트, DB에는 SHA-256만, 30분, 한 번. 주소의 `#` 뒤에 넣어 서버·프록시 기록과 Referer에 남지 않고, 열면 주소창에서 지운다.
- 링크 주소는 `SINGIT_PUBLIC_URL` 설정값만 쓴다(Host 헤더 위조 방지). 가입 여부와 관계없이 같은 응답을 준다.
- 제한: 재설정 요청 IP 10회·주소 5회·전체 200회/시간, 확인 IP 20회/15분, 탈퇴 5회/15분. 주소는 해시로만 기록한다.
- SMTP는 TLS 필수(이 컴퓨터 안의 주소만 예외). 메일 로그에는 종류와 오류 코드만 남는다.
- 메일을 켜면 앱 컨테이너가 바깥으로 접속할 수 있게 된다(`deploy/compose.mail.yml`). 목적지를 SMTP 서버로 좁히는 방화벽은 없다. DB는 계속 격리된다.
- 탈퇴는 비밀번호를 다시 확인하며, 탈퇴한 계정은 운영자도 되살릴 수 없다.
