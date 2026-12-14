# SECURITY — 보안 설계와 Phase별 적용 상태

Phase 1은 서버 API가 없는 프론트엔드 프로토타입이다. 아래 규칙 중 **브라우저에서 구현한 것은 Phase 2 서버에서 같은 규칙으로 다시 검증**해야 한다(클라이언트 검증은 신뢰하지 않는다).

| 항목 | 규칙 | Phase 1 | Phase 2 할 일 |
|---|---|---|---|
| 파일 형식 | MIME 허용 목록 + 매직바이트(`sniffAudio`: MP3/WAV/M4A/FLAC/OGG) | ✅ 브라우저 검사, 단위 테스트 | 서버 업로드 핸들러에서 재검증 |
| 파일 크기 | 30MB 이하, 0바이트 거부 | ✅ | 스트리밍 업로드 한도, 프록시 body limit |
| 파일명 | 경로 구분자·제어문자·예약 문자 제거(`safeFileName`), 저장명은 서버 생성 ID | ✅ 표시용 정제 | 저장 경로를 ID로만 구성, 경로 결합 금지 |
| 무결성 | 원본 SHA-256 + 서버 UTC 시각 + 사용자 ID/음원 ID | ⚠️ 브라우저 계산(미리보기) | 서버에서 계산·불변 저장, 변경 이력 |
| 동일 해시 | 경고·검토 큐, 권리 판정 금지 | ✅ 경고 문구 | 검토 큐 + 운영자 알림 |
| SNS URL | HTTPS, 허용 호스트(YouTube/Instagram/TikTok), 계정정보·포트 거부, **플랫폼별 ‘영상 하나’ 경로·ID만 허용**(채널·프로필·재생목록·검색 거부), 표준 주소로 정리 | ✅ `validateSnsUrl` + 단위 테스트(검수 A11) | 서버 재검증. **서버가 URL로 요청하지 않음(SSRF 차단)**. 미리보기는 공식 임베드만, 실패 시 외부 링크 |
| 외부 링크 | fixture 가상 주소는 링크로 만들지 않음. 사용자 제출 주소는 **렌더 직전 `validateSnsUrl` 재검증** 후 `target=_blank rel="noopener noreferrer nofollow"`, `referrerPolicy=no-referrer`, 외부 이동·미검증 고지 | ✅ `CoverVideoLink`(검수 A05) | `rel="ugc"` 검토, CSP |
| XSS | React 이스케이프, `dangerouslySetInnerHTML` 미사용, 입력 길이 제한 | ✅ | CSP 헤더, 업로드 파일 `Content-Disposition`/`nosniff` |
| CSRF | 상태 변경은 POST + SameSite 쿠키 + CSRF 토큰 | N/A | 구현 |
| IDOR/권한 | 리소스 소유자 서버 검증. 챌린지 전이는 소유자만(`transitionChallenge`) | ⚠️ 클라이언트 로직만, 시연용 “창작자 시점” 전환 존재 | 세션 사용자 기준 서버 검증, 운영자 RBAC |
| 재생 접근 | 권리 미확인·게시중단 곡은 목록·상세·참여·재생에서 제외(`isPublic`), 재생 중 게시중단 시 즉시 정지 | ✅ (검수 A02) | 서명된 단기 URL, 권한 확인 후 발급, 서버 응답에서 제외 |
| Rate limit | 업로드·커버 제출·신고·로그인 | N/A | IP+계정 기준 제한 |
| 감사 로그 | 신고·게시중단·권리 확인·운영자 행동 | ⚠️ 브라우저 시연 기록(신고 `log`, 곡 `rightsLog`: 처리자·시각·이전/이후·사유). 서버 감사 로그 아님 | append-only 테이블, 처리자=인증된 운영자 ID, 삭제 API 없음 |
| 챌린지 참여 | `challengeId`의 존재·곡·상태·마감 시각 검사, 제출 직전 재검사 | ✅ `checkChallengeEntry`(검수 A01/A04) | 커버 제출 API에서 서버 시각으로 재검증 |
| 비공개 곡 소유자 화면 | 다른 계정의 곡은 ‘없음’ 처리 | ⚠️ 시연 계정 기준 | 세션 사용자 기준 서버 검증(IDOR) |
| 비밀정보 | 환경변수, `.env.example`만 커밋 | ✅ (현재 비밀 없음) | 시크릿 관리, 로그 마스킹 |
| 외부 노출 | `start.sh` 기본 `0.0.0.0:3000`(사용자 결정, 같은 네트워크에서 접근 가능), `review.sh`는 `127.0.0.1:3001`. `HOST`는 형식 검사. 인터넷 공개 배포 없음 | ⚠️ LAN 노출(의도) | 배포는 별도 승인 |
| 공급망 | 패키지 정확한 버전 고정, lockfile 커밋, 외부 스킬 Hook/바이너리 검토 | ✅ (`docs/SKILLS.md`) | `npm audit` CI, Dependabot |
| 오디오 | 자동재생 없음, 사용자 조작만 | ✅ E2E 검증 | — |

## 알려진 Phase 1 한계 (보안 아님을 명시)
- 로그인·운영자 화면은 시연이다. 누구나 `/admin`을 열 수 있고 “창작자 시점” 토글로 소유자 동작을 흉내 낼 수 있다. 데이터는 그 브라우저 localStorage에만 있어 다른 사용자에게 영향이 없다.
- 외부 공개 배포 금지(MASTER §9). `robots: noindex` 설정.
