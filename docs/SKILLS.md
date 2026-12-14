# SKILLS — 스킬 목록, 출처, 버전, 설치 결과

조사일: 2026-12-14. 모든 외부 저장소는 `--depth 1`로 받아 파일 구성·실행 스크립트·Hook을 검토한 뒤 **프로젝트 범위**(`.claude/skills/`)에만 설치했다. 사용자 전역(`~/.claude`)에는 아무것도 설치하지 않았다.

## 설치 결과

| 스킬 | 출처 / 커밋 | 버전 | 설치 방식 | 결과 | MASTER 역할 |
|---|---|---|---|---|---|
| frontend-design | github.com/anthropics/skills `c82f95bc9d46` (2026-12-04) | example-skills 플러그인 | 사용자가 설치한 `example-skills@anthropic-agent-skills` 플러그인을 `.claude/settings.json`에서 프로젝트 활성화 | ✅ 사용함 | 시안 구현 |
| webapp-testing | 같은 플러그인 | 〃 | 〃 | ✅ 활성 (Playwright를 프로젝트에 직접 구성해 사용) | 실제 브라우저 검증 |
| ui-ux-pro-max | github.com/nextlevelbuilder/ui-ux-pro-max-skill `dc798091282c` (2026-12-13) | plugin 2.15.0 | `.claude/skills/ui-ux-pro-max` 복사 (로컬 Python 검색, 네트워크·외부 패키지 없음 확인) | ✅ UX 영역 검색·대비 기준에 사용 | 토큰/UX |
| impeccable | github.com/pbakaus/impeccable `0e4429a4774e` (2026-12-13) | 4.13.8 (엔진 0.1.42) | `.claude/skills/impeccable` 복사, **Hook 미설치** | ⚠️ 부분 사용 — 아래 참고 | 검수 |
| web-design-guidelines | github.com/vercel-labs/agent-skills `18e8440f8e9e` (2026-12-11) | 1.1.0, 지침 스냅샷 SHA-256 `d246b026…0234` 일치 확인 | 복사 | ✅ 사용 | 접근성 |
| react-best-practices | 같은 저장소 | 1.0.0 | 복사 | ✅ 설치 (Phase 2 코드 리뷰용) | React 성능 |
| superpowers (writing-plans, test-driven-development, verification-before-completion, systematic-debugging) | github.com/obra/superpowers `522986dabe61` (2026-12-11) | 7.1.0 | 4개 스킬만 `superpowers-*` 이름으로 복사, **SessionStart Hook 미설치** | ✅ 설치 | 계획/테스트 |
| shadcn/ui skills | ui.shadcn.com/docs/skills | — | **설치 안 함** | ⏸ 보류 | — |

## 검토에서 내린 판단

- **Superpowers 플러그인 Hook 제외**: `hooks/hooks.json`이 매 세션 시작(`startup|clear|compact`)마다 스크립트를 실행해 지침을 주입한다. 승인된 시안·MASTER 우선순위와 충돌할 수 있어 스킬 파일만 가져왔다.
- **Impeccable 엔진 실행 보류**: `scripts/impeccable` 런처는 플랫폼 바이너리가 없으면 GitHub Releases에서 네이티브 바이너리를 내려받아 실행한다. 체크섬도 같은 저장소의 파일과 비교하므로 독립 검증이 아니다. 검토되지 않은 외부 실행 파일이라 실행하지 않았고, 스킬의 공식 대체 경로(“Launcher unavailable”)대로 `reference/critique-rubric.md`를 직접 읽어 비평했다. 플러그인 Hook(`plugin/hooks`)도 설치하지 않았다. 엔진을 쓰려면 바이너리 출처 검토 후 사용자 승인이 필요하다.
- **shadcn/ui 미설치**: 홈 시안은 노래방 선곡기 고유 부품이라 shadcn 기본 컴포넌트를 거의 전부 재스타일해야 한다. Phase 1은 자체 부품(`src/components/ui.tsx`)으로 충분해 shadcn 자체를 쓰지 않았고, 스킬도 넣지 않았다. Phase 2에서 복잡한 폼·데이터 테이블이 필요해지면 재검토.
- **중복 정리** (“중복되는 스킬은 하나만 적용”): 디자인 생성은 frontend-design 하나, 검수는 impeccable 하나, 접근성은 web-design-guidelines 하나. ui-ux-pro-max의 `--design-system` 생성 기능은 시안과 다른 스타일을 제안하므로 쓰지 않고 UX 영역 검색만 사용. ui-ux-pro-max 저장소의 다른 스킬(design, brand, banner 등)은 중복이라 설치하지 않음.
- **권한**: 어떤 외부 스킬도 승인된 시안을 바꿀 권한이 없다 (`CLAUDE.md` 우선순위).

## 프로젝트 전용 스킬

| 스킬 | 경로 | 용도 |
|---|---|---|
| singit-product | `.claude/skills/singit-product/SKILL.md` | 변경 금지 정책, 용어 정의 |
| singit-security | `.claude/skills/singit-security/SKILL.md` | 업로드·URL·권한·감사 로그 |
| singit-design | `.claude/skills/singit-design/SKILL.md` | 토큰·부품·홈 변경 금지 |
| singit-qa | `.claude/skills/singit-qa/SKILL.md` | 검증 명령·반응형·보고 |

우선순위는 `CLAUDE.md`에 연결되어 있다.

## 갱신 방법
저장소를 다시 받아 커밋을 확인하고, 스크립트·Hook 변경을 검토한 뒤 해당 디렉터리만 교체하고 이 표의 커밋을 갱신한다.
