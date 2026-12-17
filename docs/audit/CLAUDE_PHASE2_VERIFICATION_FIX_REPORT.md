# CLAUDE_PHASE2_VERIFICATION_FIX_REPORT — Codex 수정 검증(V-01~03) 대응

- 지시: `docs/audit/CODEX_PHASE2_FIX_VERIFICATION.md`(대상 `bbf314f`). 작성 2026-12-15, 브랜치 `phase2`.
- **정정(2026-12-17, `CODEX_PHASE2_VERIFICATION_RECHECK.md` RV-01)**: 아래 V-01의 “같은 계정은 이전 요청이 끝난 뒤 저장”은 A→로그아웃→A에서만 성립했고, A→B→A에서는 옛 저장이 최신 예약을 덮었다. `ownerId`도 계정만 확인할 뿐 순서를 보장하지 않는다. 재수정은 `docs/audit/CLAUDE_PHASE2_RECHECK_FIX_REPORT.md`. 원문은 그대로 둔다.
- 범위: V-01 코드 재수정, V-02·V-03 문서 정정. Phase 3·배포·결제는 하지 않았다.

## 1. 검증 환경과 실행 결과

| 항목 | 값 |
|---|---|
| 검사 서버 | `http://localhost:3100`(Playwright 검사 서버, 끝나면 내려감) |
| BUILD_ID | `.next-test/BUILD_ID` = `BLGer3LvSjPOIYLB3sJ4j`(최종 `test.sh` 빌드) |
| 검사 DB | `singit_p2fix_test` + `var/uploads-p2fix-test`(기존 대응에서 만든 별도 검사 DB). `singit_test`(Codex Phase 2 검수 증거)와 Codex가 만든 `singit_codexverify_test`·`var/uploads-codexverify-test`는 건드리지 않았다 |
| 기존 서버 | `0.0.0.0:3000`·`127.0.0.1:3001`은 종료·교체하지 않음 |

직접 실행한 명령:

| 명령 | 결과 |
|---|---|
| `source .run/p2fix-env.sh && bash scripts/test.sh` | **종료코드 0, 214 passed**(unit 66 · api 35 · mobile-390 82 · pc-1440 31), 실패·건너뜀 0. lint·typecheck·build·db·migrate-test·playwright 모두 PASS. 로그 `.run/p2verify-testsh.log` |
| 수정 전 `tests/unit/queue-sync.spec.ts`(새 회귀, 고치기 전 코드) | **실패**: 첫 시나리오에서 B 서버 목록 `undefined`(기대 `["song-B"]`). 직렬 모드라 나머지는 실행되지 않음 |
| 수정 후 `queue-sync.spec.ts --repeat-each=3` | 12 passed(4개 × 3) |
| 수정 후 `phase2-fixes`(unit·api·mobile-390) `--repeat-each=3` | 87 passed. 계정 전환 E2E 1건 실패 → 테스트의 A 확인 방법 수정(아래 V-01) 후 `--repeat-each=5` 5 passed |
| Codex 재현 스크립트 `npx tsx docs/audit/phase2-fix/codex-queue-repro.ts` | 결함이 있다고 단정하는 스크립트라 이제 **단언 실패**: PUT이 A·B 각 1회, 서버 B=`["song-B"]`, 화면 `["song-B"]`, 상태 `idle`. 결과 `docs/audit/phase2-fix/codex-queue-repro-after-fix.log`(Codex의 원 로그는 수정하지 않음) |

## 2. V-01 (P2) 계정 전환 중 새 예약 누락 — 수정

**원인(Codex 진단과 같음)**: 진행 중 표시 `queueInFlight`가 전역 하나였다. 그래서 A의 늦은 요청이 B의 저장을 막았다. A 응답이 끝나면 계정 불일치로 반환하면서 B의 남은 변경을 다시 보내지 않았다.

**추가로 찾은 결함**: 강화한 실제 브라우저 검사에서 발견했다.
- 붙잡아 둔 A의 요청이 늦게 나가면서 B의 세션 쿠키로 도착해, **B의 서버 예약을 A의 목록으로 덮었다**. 수정 전 실측: B 서버 목록이 `["s1008","s1005"]`.
- Playwright 가로채기에서는 쿠키를 실제 전송 시점에 붙이기 때문에 드러났다.
- 클라이언트가 응답을 무시하는 것만으로는 서버 쓰기를 막을 수 없다(Codex 권고 “단순 무시만으로는 부족”과 같은 결론).

**수정**(`src/lib/store.ts`, `src/server/services/me.ts`, `src/app/api/me/queue/route.ts`):
1. 동기화 상태를 **로그인 세션 세대**별로 관리한다. `setMe`·`boot`가 부르는 `resetQueueSync`가 세대를 올린다.
   - 진행 중 요청은 `{세대, 계정, 완료}`로 기록한다.
   - 이전 세대의 요청은 현재 세대의 저장을 막지 않는다. 응답이 와도 현재 화면·상태를 바꾸지 않는다.
2. 같은 계정 재로그인은 서버 도착 순서를 지키기 위해 이전 요청이 끝난 뒤 새 저장을 보낸다. 기다리는 동안 상태는 ‘저장 중’이다.
3. PUT 본문에 `ownerId`(화면이 저장하려는 계정)를 싣는다. 서버는 세션 회원과 다르면 **409 `OWNER_MISMATCH`**로 거부하고 목록을 바꾸지 않는다. `ownerId` 생략은 이전과 같이 허용한다(API 호환).

**회귀**:
- `tests/unit/queue-sync.spec.ts`(신규, 실제 zustand 스토어 + 모의 HTTP):
  1. A 저장이 늦게 **성공**하는 동안 B가 예약 → B 저장 완료, 화면·서버 `["song-B"]`, 상태 idle. A 응답은 B를 바꾸지 않음.
  2. 같은 경로에서 A가 **실패** → B는 정상 저장, B 화면에 오류 없음.
  3. **같은 계정 재로그인** → 새 저장은 이전 요청이 끝난 뒤 전송, 서버 최종값 = 새 의도.
  4. B 저장이 실패하면 A의 늦은 응답과 상관없이 B 화면에 실패 안내가 남음.
  5. A의 요청이 **B 세션으로 도착**해도 409로 거부되고 B 목록 그대로.
- `tests/api/phase2-fixes.spec.ts`: 다른 `ownerId`면 409 `OWNER_MISMATCH`이고 목록이 바뀌지 않음. 같은 `ownerId`·생략은 저장됨.
- `tests/e2e/phase2-fixes.spec.ts` “저장 중 로그아웃 후 다른 계정으로 로그인”을 Codex 지적대로 강화했다:
  - 페이지를 다시 불러오지 않는다. 로그아웃 → 상단 로그인 링크 → 로그인 → 하단 ‘홈’으로 모두 화면 안에서 이동한다.
  - A 요청을 붙잡아 둔 채 B가 새 곡(1007)을 예약하면, A가 끝나기 전에 B 서버 목록이 3곡이 된다.
  - A를 풀어 준 뒤에도 화면 ‘예약 3곡’·안내 없음, B 서버 3곡 그대로, A의 DB 예약 `["s1005"]` 그대로.
  - A 확인은 DB 직접 조회로 바꿨다. A의 API 세션은 브라우저 로그아웃으로 끝나 401이 나오므로, 같은 기대값을 DB로 확인한다.
  - A의 늦은 요청(409/401)은 `expectFailure`로 의도한 실패로 명시했다.

**화면**: 안내·버튼 구성은 바꾸지 않았다(기존 캡처 `phase2-fix/screens/02~04`가 그대로 유효). 저장 로직만 바뀌었다.

## 3. V-02 (P3) 오래된 신고 처리 오류 코드 — 문서 정정
`docs/API.md`: 잠근 뒤 허용되지 않는 상태면 409 `INVALID_TRANSITION`(대부분의 경합), 조건부 갱신 0건이면 409 `STALE`로 구분해 적었다. 오류 코드 목록에 `OWNER_MISMATCH`·`TERMS_CHANGED`를 추가했다. 이전 보고서의 해당 줄에는 정정 표시를 달았다. 코드는 바꾸지 않았다(두 코드 모두 409이고 화면은 “새로고침” 안내로 같게 다룬다).

## 4. V-03 (P3) 홈 캐시 설명 — 문서 정정
실제 `/api/catalog`는 **곡 번호 오름차순 첫 1,000곡**이고, 로그인하면 공개 곡과 내 곡(비공개 포함)을 합친 집합이다. 따라서 캐시 밖으로 밀리는 것은 번호가 큰(나중에 등록된) 곡이다.

정정한 곳: `docs/API.md`(catalog 행), `PRODUCT_SPEC.md`, `PROGRESS.md`, `DECISIONS.md` D-41, 이전 보고서(정정 표시).

정렬은 바꾸지 않았다. 홈 선곡기 동작은 승인 대상이므로 바꾸려면 사용자 결정이 필요하다. 그 밖의 곡은 기존대로 번호 입력(서버 조회)과 탐색으로 접근한다.

## 5. 남은 제한·미검증
- 화면 캡처는 다시 찍지 않았다(화면 구성 변경 없음).
- 홈 캐시가 번호 오름차순이라, 곡이 1,000개를 넘으면 새 곡이 홈 목록에 나타나지 않는다. 정렬을 바꿀지(예: 최신순)는 홈 동작 변경이므로 **사용자 결정이 필요**하다.
- 실기기·여러 서버·DB 장애 상황은 검증하지 않았다.
- Codex가 만든 검사 DB·저장소와 이전 대응의 검사 DB들은 지우지 않았다.
