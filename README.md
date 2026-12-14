# SINGIT Claude Code 착수 패키지
프로젝트 디렉터리에 압축을 풀고 Claude Code를 실행한 뒤 아래 한 줄을 입력합니다.

`@specs/MASTER_V1.0.md @docs/reference/home-reference.webp 두 파일을 직접 읽고 MASTER 지시문에 따라 Phase 0과 Phase 1을 실행해. 디자인 승인 게이트에서 멈춰.`

원본 이미지와 전체 개발 지시문이 포함되어 있습니다. 프로그램 자체는 아직 개발되지 않았습니다.

---

## 개발 현황 (2026-12-14)
Phase 0·1 완료, **디자인 승인 대기**. 자세한 내용은 `docs/PROGRESS.md`.

```bash
bash scripts/setup.sh   # 설치 (반복 실행 가능)
bash scripts/start.sh   # http://localhost:3000
bash scripts/stop.sh
bash scripts/test.sh    # lint → typecheck → build → Playwright
```
