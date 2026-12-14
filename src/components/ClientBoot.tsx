"use client";

import { useEffect } from "react";
import { useStore } from "@/lib/store";

/** 화면 선호 복원 → 로그인 정보·카탈로그 불러오기(+주기적 갱신) + 모바일 키보드 열림 감지(하단 도크 숨김) */
export function ClientBoot() {
  useEffect(() => {
    void Promise.resolve(useStore.persist.rehydrate()).then(() => useStore.getState().boot());
  }, []);

  // 화면으로 돌아오거나 1분마다 곡 목록을 다시 받는다(그 사이 게시중단된 곡은 재생을 멈추고 목록에서 뺀다)
  useEffect(() => {
    const refresh = () => {
      const s = useStore.getState();
      if (s.hydrated && document.visibilityState === "visible") void s.refreshCatalog().catch(() => undefined);
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const coarse = window.matchMedia("(pointer: coarse)");
    const isTextField = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.tagName === "TEXTAREA" ||
        (t.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "file", "range"].includes((t as HTMLInputElement).type)));
    const onIn = (e: FocusEvent) => {
      if (coarse.matches && isTextField(e.target)) root.dataset.kbOpen = "true";
    };
    const onOut = () => {
      // 다음 포커스 대상이 정해진 뒤 판단
      setTimeout(() => {
        if (!isTextField(document.activeElement)) delete root.dataset.kbOpen;
      }, 0);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  return null;
}
