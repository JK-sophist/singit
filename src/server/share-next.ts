/**
 * 같은 결과가 필요한 동시 요청을 묶는다. 요청은 자기보다 '나중에 시작한' 실행의 결과만 받는다:
 * 이미 진행 중인 실행에 끼어들지 않으므로 방금 저장한 내용이 빠진 옛 결과를 받는 일이 없다(시간으로 만료되는 캐시가 아님).
 */
export function shareNext<T>(run: () => Promise<T>): () => Promise<T> {
  let active: Promise<unknown> | null = null;
  let next: Promise<T> | null = null;
  const start = (): Promise<T> => {
    const p = run();
    const mine: Promise<unknown> = p.then(
      () => undefined,
      () => undefined,
    ).then(() => {
      if (active === mine) active = null;
    });
    active = mine;
    return p;
  };
  return () => {
    if (!active) return start();
    next ??= active.then(() => {
      next = null;
      return start();
    });
    return next;
  };
}
