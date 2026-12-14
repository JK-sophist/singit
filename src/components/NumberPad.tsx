"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Delete } from "lucide-react";
import { isPublic } from "@/lib/domain";
import { useStore, userById } from "@/lib/store";
import { Sheet } from "./Sheet";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"] as const;

export function NumberPad() {
  const open = useStore((s) => s.numberPadOpen);
  const setOpen = useStore((s) => s.openNumberPad);
  const songs = useStore((s) => s.songs);
  const selectSong = useStore((s) => s.selectSong);
  const router = useRouter();
  const pathname = usePathname();
  const [digits, setDigits] = useState("");
  const [tried, setTried] = useState(false);

  const match = digits ? songs.find((s) => isPublic(s) && String(s.number) === digits) : undefined;

  const close = () => {
    setOpen(false);
    setDigits("");
    setTried(false);
  };

  const confirm = () => {
    setTried(true);
    if (!match) return;
    selectSong(match.id);
    close();
    if (pathname !== "/") router.push("/");
  };

  const press = (k: (typeof KEYS)[number]) => {
    if (k === "del") {
      setDigits((d) => d.slice(0, -1));
      setTried(false);
    } else if (k === "ok") confirm();
    else {
      setDigits((d) => (d.length >= 5 ? d : d + k));
      setTried(false);
    }
  };

  return (
    <Sheet open={open} onClose={close} title="번호로 곡 찾기" testId="number-pad">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          confirm();
        }}
      >
        <label htmlFor="song-number" className="mb-2 block text-[15px] font-semibold text-muted-blue">
          곡 번호를 누르세요
        </label>
        <input
          id="song-number"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={5}
          value={digits}
          onChange={(e) => {
            setDigits(e.target.value.replace(/\D/g, "").slice(0, 5));
            setTried(false);
          }}
          aria-describedby="song-number-result"
          className="font-retro w-full rounded-md border-2 border-ink bg-brown px-4 py-3 text-[34px] leading-none text-yellow placeholder:text-cream/50"
          placeholder="0000"
        />
        <div id="song-number-result" role="status" aria-live="polite" className="mt-2 min-h-[48px] text-[16px]">
          {match ? (
            <p>
              <span className="font-bold">{match.title}</span>
              <span className="text-muted-blue">, {userById(match.creatorId)?.name} 작곡</span>
              <Link href={`/songs/${match.id}`} onClick={close} className="ml-2 font-semibold text-yellow underline underline-offset-4">
                곡 정보
              </Link>
            </p>
          ) : digits && (tried || digits.length >= 4) ? (
            <p className="font-semibold text-yellow">{digits}번 곡이 없어요. 번호를 다시 확인해 주세요.</p>
          ) : (
            <p className="text-muted-blue">예: 1005</p>
          )}
        </div>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {KEYS.map((k) =>
            k === "ok" ? (
              <button key={k} type="submit" className="btn-cta" disabled={!digits}>
                선택
              </button>
            ) : (
              <button key={k} type="button" className="btn-key font-retro text-[22px]" onClick={() => press(k)} aria-label={k === "del" ? "한 자리 지우기" : k}>
                {k === "del" ? <Delete aria-hidden size={22} /> : k}
              </button>
            ),
          )}
        </div>
      </form>
    </Sheet>
  );
}
