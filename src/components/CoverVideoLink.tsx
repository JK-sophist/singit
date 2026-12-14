"use client";

import { ExternalLink } from "lucide-react";
import { PLATFORM_LABEL, validateSnsUrl } from "@/lib/domain";
import type { Cover } from "@/lib/types";

/**
 * 커버 영상 열기.
 * - 사용자가 제출한 주소(source: "user")만 링크로 연다. 렌더 직전에 다시 형식 검증해
 *   저장소가 조작돼도 javascript: 같은 주소가 href에 들어가지 않게 한다.
 * - 시연 fixture 주소는 가상 주소라 열지 않고 그렇다고 표시한다.
 * - 외부 영상의 실재·내용·권리는 SINGIT이 확인하지 않는다.
 */
export function CoverVideoLink({ cover, singerName }: { cover: Cover; singerName: string }) {
  const check = cover.source === "user" ? validateSnsUrl(cover.url) : null;
  if (!check || !check.ok) {
    return (
      <span
        className="shrink-0 rounded border border-white/60 px-2 py-1 text-[12px] font-semibold text-muted-blue"
        title="시연용 가상 주소라 열 수 없어요"
        data-testid="cover-dummy"
      >
        시연 더미
      </span>
    );
  }
  return (
    <a
      href={check.normalized}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      referrerPolicy="no-referrer"
      className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-md border-[1.5px] border-white px-3 text-[14px] font-bold text-white hover:bg-blue-deep"
      aria-label={`${singerName}님의 커버 영상 열기, ${PLATFORM_LABEL[cover.platform]} 새 창`}
      data-testid="cover-video-link"
    >
      영상 열기
      <ExternalLink aria-hidden size={15} />
    </a>
  );
}

export const COVER_LINK_NOTE = "영상 열기는 새 창에서 외부 SNS로 이동해요. SINGIT은 영상의 실재·내용·권리를 확인하지 않아요. 시연 더미는 가상 주소라 열지 않아요.";
