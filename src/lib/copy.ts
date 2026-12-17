/** 글자 복사. http 주소(같은 네트워크의 다른 기기)에서는 navigator.clipboard가 없어 예전 방식으로 복사한다 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const focused = document.activeElement as HTMLElement | null;
    const el = document.createElement("textarea");
    el.value = text;
    el.readOnly = true;
    el.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(el);
    el.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      el.remove();
      focused?.focus({ preventScroll: true });
    }
  }
}
