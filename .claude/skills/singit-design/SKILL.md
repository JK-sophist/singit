---
name: singit-design
description: SINGIT 화면을 만들거나 고칠 때 사용. 노래방 선곡기 시안(home-reference.webp)의 토큰·부품·레이아웃 규칙과 홈 변경 금지 원칙을 적용한다.
---

# SINGIT 디자인 규칙

기준: `docs/reference/home-reference.webp`, 상세는 `docs/DESIGN_SYSTEM.md`.

## 변경 금지
- 승인된 홈(`src/components/home/HomeSelector.tsx`, `src/components/Dock.tsx`)의 구조·색·문구는 승인 없이 바꾸지 않는다. 버그 수정도 시각 결과가 바뀌면 승인 필요.
- Spotify/SaaS 카드형으로 바꾸지 않는다. 흰 헤드셋 오버레이를 만들지 않는다. 원본 저해상도 픽셀화를 흉내 내지 않는다.

## 토큰 (globals.css, 원시 hex 금지)
실버 `silver` 외관 / 잉크 `ink` 프레임·플레이어·메뉴 / 갈색 `brown` 선택 정보 / 파랑 `blue` 목록 / 노랑 `yellow` 강조 / 빨강 `red` 주 CTA 하나.
보조 텍스트는 바탕별 지정 토큰만: 갈색 위 `cream`, 파랑 위 `muted-blue`, 검정 위 `muted-ink`, 실버 위 `muted-silver` (모두 4.5:1 이상 검증).

## 부품
`.machine-screen`(검정 프레임) · `.btn-key`(흰 버튼) · `.btn-cta`(빨강, 화면당 하나) · `.btn-pill-dark`(검정 위) · `.chip`(파랑 위 필터) · `.paper`(폼 카드) · `PageScreen`/`BluePanel`/`Paper`/`DemoNote`/`StatusPill` (`src/components/ui.tsx`).

## 타이포
본문·제목 Pretendard. 레트로(Galmuri)는 곡 번호, "N번 곡", 번호 입력에만 (`.font-retro`).

## 레이아웃
- 모바일 우선, 360/390/430/768/1440 확인. PC(≥1024)는 좌우 콘솔로 확장, 모바일을 늘리지 않는다.
- 하단 도크(플레이어+메뉴)는 고정. 서브 화면은 `page-pad-bottom`, 홈은 뷰포트 높이 안에서 목록만 스크롤.
- 터치 목표 40px 이상(가능하면 44px), 포커스 링은 전역 노랑+검정.

## 확인
`node scripts/capture-screens.mjs` 결과를 원본과 나란히 비교하고 `tests/e2e/responsive.spec.ts`를 통과시킨다.
