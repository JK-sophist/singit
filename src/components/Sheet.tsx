"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** 네이티브 <dialog> 기반 모달. 포커스 가두기, Esc 닫기, 닫힐 때 포커스 복귀를 브라우저가 처리한다. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  labelledBy,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  labelledBy?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = labelledBy ?? `sheet-${title.replace(/\s+/g, "-")}`;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Next.js가 이전 페이지를 숨겨 보존할 때(Activity) 열린 모달이 남지 않도록 닫는다
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/60 sm:m-auto sm:w-[420px] sm:max-w-[calc(100vw-32px)]"
    >
      <div className="machine-screen rounded-b-none pb-[calc(4px+var(--safe-b))] sm:rounded-b-[var(--radius-frame)] sm:pb-1">
        <div className="flex items-center justify-between rounded-t-[9px] bg-brown px-4 py-3">
          <h2 id={titleId} className="text-[18px] font-extrabold text-white">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-white hover:bg-brown-deep" aria-label="닫기">
            <X aria-hidden size={22} />
          </button>
        </div>
        <div className="max-h-[70dvh] overflow-y-auto overscroll-contain rounded-b-[9px] bg-blue p-4 text-white">{children}</div>
      </div>
    </dialog>
  );
}
