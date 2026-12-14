---
name: singit-security
description: 업로드, URL 입력, 권한, 신고·운영자 기능, 비밀정보를 다룰 때 사용. SINGIT 보안·권리 관리 기준(파일 검증, SSRF 차단, IDOR/XSS/CSRF, 감사 로그)을 적용한다.
---

# SINGIT 보안 규칙

상세: `docs/SECURITY.md`, `docs/RIGHTS_POLICY.md`.

- 파일: 서버에서 MIME + 매직바이트(`sniffAudio`) + 크기(30MB) 재검증. 저장 파일명은 서버 생성 ID, 원본 이름은 `safeFileName` 표시용만. SHA-256과 서버 UTC 시각 기록.
- 동일 해시: 경고/검토 큐로. 권리 판정 문구 금지.
- SNS URL: `validateSnsUrl` (HTTPS, 허용 호스트, 계정정보·포트 금지). 서버가 그 URL로 요청하지 않는다. 미리보기는 공식 임베드만, 실패 시 외부 링크.
- 권한: 모든 변경 API는 세션 사용자 ↔ 리소스 소유자 서버 검증(IDOR). 챌린지 전이는 `transitionChallenge`와 같은 규칙을 서버에서.
- 입력: 길이 제한, React 이스케이프 유지, `dangerouslySetInnerHTML` 금지. 상태 변경은 POST + CSRF 토큰/SameSite 쿠키. rate limit (업로드·제출·신고·로그인).
- 권리 미확인 곡은 공개 목록·재생 URL 노출 금지. 원곡 권리와 가창자 실연 권리는 별도로 다룬다.
- 신고·게시중단·소명은 모두 감사 로그(누가, 언제, 무엇을). 로그 삭제 API 없음.
- 비밀정보는 환경변수, `.env.example`만 커밋. 외부 키를 실행 필수 조건으로 만들지 않는다.
- 외부 스킬/바이너리는 검토 전 실행하지 않는다 (예: impeccable 엔진 다운로드 보류).
