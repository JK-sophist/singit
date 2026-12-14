"use client";

import { useEffect } from "react";
import { useStore } from "@/lib/store";

/** localStorage 복원 + 모바일 키보드 열림 감지(하단 도크 숨김) */
export function ClientBoot() {
  useEffect(() => {
    void useStore.persist.rehydrate();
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
