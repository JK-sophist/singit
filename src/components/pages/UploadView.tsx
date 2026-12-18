"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api";
import { AUDIO_ACCEPT, CLOCK_LABEL, formatUtc, safeFileName, validateAudioFile } from "@/lib/domain";
import { useStore } from "@/lib/store";
import { GENRES, type Genre, type Song, type VoiceType } from "@/lib/types";
import { LoadingScreen, LoginRequired, PageScreen, Paper, PaperTitle } from "../ui";

/** duplicate: 같은 파일이 이미 등록돼 있음(서버 확인). duplicateOf: 공개 곡이면 그 제목 */
type Checked = { name: string; sha256: string | null; size: number; kind: string; duplicate?: boolean; duplicateOf?: string | null };

/** 같은 네트워크의 다른 기기가 http 주소로 들어오면 브라우저가 crypto.subtle을 주지 않는다 → null. 해시와 중복은 등록할 때 서버가 확인한다 */
async function sha256Hex(buf: ArrayBuffer): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 파일 고르기: 브라우저에서 먼저 형식·크기를 검사하고(빠른 안내), 서버가 등록 시 같은 규칙과 ffprobe로 다시 검증한다. */
function useAudioPick(checkDuplicate: boolean) {
  const [state, setState] = useState<{ busy: boolean; error: string; file: Checked | null; raw: File | null }>({ busy: false, error: "", file: null, raw: null });
  const pick = async (f: File | undefined) => {
    if (!f) return setState({ busy: false, error: "", file: null, raw: null });
    setState({ busy: true, error: "", file: null, raw: null });
    const buf = await f.arrayBuffer();
    const check = validateAudioFile({ name: f.name, size: f.size, type: f.type }, new Uint8Array(buf.slice(0, 16)));
    if (!check.ok) return setState({ busy: false, error: check.error, file: null, raw: null });
    const hash = await sha256Hex(buf);
    let dup: { duplicate: boolean; title: string | null } = { duplicate: false, title: null };
    if (checkDuplicate && hash) {
      dup = await apiFetch<{ duplicate: boolean; title: string | null }>(`/api/songs/hash-check?sha256=${hash}`).catch(() => dup);
    }
    setState({
      busy: false,
      error: "",
      file: { name: safeFileName(f.name), sha256: hash, size: f.size, kind: check.kind, duplicate: dup.duplicate, duplicateOf: dup.title },
      raw: f,
    });
  };
  return { ...state, pick };
}

export function UploadView() {
  const me = useStore((s) => s.me);
  const hydrated = useStore((s) => s.hydrated);
  const merge = useStore((s) => s.merge);
  const uid = useId();
  const audio = useAudioPick(true);
  const mr = useAudioPick(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    title: "",
    genre: "" as Genre | "",
    voice: "목소리 무관" as VoiceType,
    bpm: "",
    lyrics: "",
    lyricLine: "",
    origin: "ai" as Song["rights"]["origin"],
    aiTool: "",
    aiPlan: "",
    licenseNote: "",
    coverOpen: true,
    rightsAgree: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Song | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  if (!hydrated) return <LoadingScreen />;
  if (!me) {
    return (
      <PageScreen title="곡 등록" back={false} meta="곡 등록과 커버 모집은 무료예요. 보상 없이도 첫 커버를 요청할 수 있어요.">
        <LoginRequired next="/upload">곡을 등록하려면 로그인하세요. 등록한 곡은 MY에서 관리해요.</LoginRequired>
      </PageScreen>
    );
  }

  if (done) {
    return (
      <PageScreen eyebrow={<span className="font-retro">{done.number}번 곡</span>} title="등록을 받았어요" meta="권리 정보를 운영자가 확인한 뒤 공개돼요. 그 전에는 나만 볼 수 있어요.">
        <Paper>
          <PaperTitle>등록 기록</PaperTitle>
          <dl className="text-[14px]">
            <dt className="font-bold">원본 SHA-256</dt>
            <dd className="mb-2 break-all font-mono text-[13px]" data-testid="upload-sha">
              {done.integrity.sha256}
            </dd>
            <dt className="font-bold">등록시각</dt>
            <dd>
              {formatUtc(done.integrity.registeredAt)} ({CLOCK_LABEL[done.integrity.clock]})
            </dd>
          </dl>
          {done.duplicateWarning && (
            <p className="mt-2 font-semibold text-danger-ink" data-testid="dup-registered">
              같은 파일이 먼저 등록돼 있어 운영자 검토로 넘어갔어요. 권리 판정은 아니에요.
            </p>
          )}
          <p className="field-hint">서버가 파일을 받은 시점에 해시와 UTC 등록시각을 기록했어요. 법적 저작권 등록은 아니에요.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/my/songs/${done.id}`} className="btn-cta" data-testid="go-my-song">
              내 곡 상태 보기
            </Link>
            <Link href="/proof" className="btn-key">
              등록시점 증명 알아보기
            </Link>
          </div>
        </Paper>
      </PageScreen>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormError("");
    const er: Record<string, string> = {};
    if (!audio.file) er.audio = audio.error || "원곡 음원 파일을 고르세요.";
    if (!form.title.trim()) er.title = "곡 제목을 입력하세요.";
    if (!form.genre) er.genre = "장르를 고르세요.";
    const bpm = Number(form.bpm);
    if (form.bpm && (!Number.isInteger(bpm) || bpm < 30 || bpm > 250)) er.bpm = "빠르기는 30~250 사이 숫자로 입력하세요.";
    if (!form.lyrics.trim()) er.lyrics = "가사를 입력하세요. 가창자가 따라 부를 수 있어야 해요.";
    if (form.origin === "ai" && !form.aiTool.trim()) er.aiTool = "사용한 AI 도구 이름을 입력하세요.";
    if (form.origin === "ai" && !form.aiPlan.trim()) er.aiPlan = "생성 당시 플랜을 입력하세요. 상업적 이용 가능 여부 확인에 필요해요.";
    if (form.origin === "licensed" && !form.licenseNote.trim()) er.licenseNote = "이용허락 내용을 적어 주세요.";
    if (!form.rightsAgree) er.rightsAgree = "권리 확인에 동의해야 등록할 수 있어요.";
    if (!mr.file) er.mr = mr.error || "MR 파일을 고르세요. 가창자가 MR에 맞춰 불러요.";
    setErrors(er);
    const first = Object.keys(er)[0];
    if (first) {
      document.getElementById(`${uid}-${first}`)?.focus();
      return;
    }
    const fd = new FormData();
    fd.set("title", form.title.trim());
    fd.set("genre", form.genre);
    fd.set("voice", form.voice);
    fd.set("bpm", form.bpm);
    fd.set("lyrics", form.lyrics.trim());
    fd.set("lyricLine", form.lyricLine.trim());
    fd.set("origin", form.origin);
    fd.set("aiTool", form.origin === "ai" ? form.aiTool.trim() : "");
    fd.set("aiPlan", form.origin === "ai" ? form.aiPlan.trim() : "");
    fd.set("licenseNote", form.licenseNote.trim());
    fd.set("coverOpen", String(form.coverOpen));
    fd.set("rightsAgree", String(form.rightsAgree));
    fd.set("audio", audio.raw!);
    fd.set("mr", mr.raw!);
    setBusy(true);
    try {
      const song = await apiFetch<Song>("/api/songs", { form: fd });
      merge({ songs: [song] });
      setDone(song);
      window.scrollTo({ top: 0 });
    } catch (err2) {
      const f = err2 instanceof ApiClientError ? err2.fields : {};
      const msg = err2 instanceof ApiClientError ? err2.message : "잠시 후 다시 시도해 주세요.";
      if (Object.keys(f).length) {
        setErrors(f);
        document.getElementById(`${uid}-${Object.keys(f)[0]}`)?.focus();
      } else if (/음원|파일|오디오|확장자|MB|초/.test(msg)) {
        setErrors({ audio: msg });
        document.getElementById(`${uid}-audio`)?.focus();
      } else {
        setFormError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) =>
    errors[k] ? (
      <p id={`${uid}-${k}-err`} className="field-error" role="alert">
        {errors[k]}
      </p>
    ) : null;
  const inv = (k: string) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${uid}-${k}-err` : undefined });

  return (
    <PageScreen title="곡 등록" back={false} meta="곡 등록과 커버 모집은 무료예요. 보상 없이도 첫 커버를 요청할 수 있어요." wide>
      <form onSubmit={submit} noValidate className="lg:grid lg:grid-cols-2 lg:gap-6">
        <div>
          <Paper aria-labelledby={`${uid}-files`}>
            <PaperTitle id={`${uid}-files`}>음원</PaperTitle>
            <label htmlFor={`${uid}-audio`} className="field-label">
              원곡 파일 (필수)
            </label>
            <input id={`${uid}-audio`} type="file" accept={AUDIO_ACCEPT} className="input py-2.5" onChange={(e) => audio.pick(e.target.files?.[0])} {...inv("audio")} data-testid="audio-file" />
            <p className="field-hint">MP3, WAV, M4A, FLAC, OGG. 30MB 이하.</p>
            <FileResult busy={audio.busy} error={audio.error} file={audio.file} testId="audio-result" />
            {err("audio")}

            <label htmlFor={`${uid}-mr`} className="field-label mt-4">
              MR 파일 (필수)
            </label>
            <input id={`${uid}-mr`} type="file" accept={AUDIO_ACCEPT} className="input py-2.5" onChange={(e) => mr.pick(e.target.files?.[0])} {...inv("mr")} data-testid="upload-mr-file" />
            <p className="field-hint">반주만 있는 음원이에요. 권리 확인이 끝나면 MR은 바꿀 수 없어요.</p>
            <FileResult busy={mr.busy} error={mr.error} file={mr.file} testId="upload-mr-result" />
            {err("mr")}
          </Paper>

          <Paper aria-labelledby={`${uid}-info`}>
            <PaperTitle id={`${uid}-info`}>곡 정보</PaperTitle>
            <label htmlFor={`${uid}-title`} className="field-label">
              제목
            </label>
            <input id={`${uid}-title`} className="input" maxLength={60} value={form.title} onChange={(e) => set("title", e.target.value)} {...inv("title")} data-testid="title" />
            {err("title")}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${uid}-genre`} className="field-label">
                  장르
                </label>
                <select id={`${uid}-genre`} className="input" value={form.genre} onChange={(e) => set("genre", e.target.value as Genre)} {...inv("genre")} data-testid="genre">
                  <option value="">고르기</option>
                  {GENRES.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
                {err("genre")}
              </div>
              <div>
                <label htmlFor={`${uid}-bpm`} className="field-label">
                  빠르기 (선택)
                </label>
                <input id={`${uid}-bpm`} className="input" inputMode="numeric" value={form.bpm} onChange={(e) => set("bpm", e.target.value.replace(/\D/g, "").slice(0, 3))} {...inv("bpm")} />
                {err("bpm")}
              </div>
            </div>
            <label htmlFor={`${uid}-voice`} className="field-label mt-4">
              어울리는 목소리
            </label>
            <select id={`${uid}-voice`} className="input" value={form.voice} onChange={(e) => set("voice", e.target.value as VoiceType)}>
              <option>목소리 무관</option>
              <option>여성 목소리</option>
              <option>남성 목소리</option>
            </select>
            <label htmlFor={`${uid}-lyrics`} className="field-label mt-4">
              가사
            </label>
            <textarea id={`${uid}-lyrics`} className="input" maxLength={5000} value={form.lyrics} onChange={(e) => set("lyrics", e.target.value)} {...inv("lyrics")} data-testid="lyrics" />
            {err("lyrics")}
            <label htmlFor={`${uid}-line`} className="field-label mt-4">
              대표 가사 한 줄 (선택)
            </label>
            <input id={`${uid}-line`} className="input" maxLength={60} value={form.lyricLine} onChange={(e) => set("lyricLine", e.target.value)} />
            <p className="field-hint">선곡기 화면에 보여요. 비워 두면 가사 첫 줄을 써요.</p>
          </Paper>
        </div>

        <div>
          <Paper aria-labelledby={`${uid}-rights`}>
            <PaperTitle id={`${uid}-rights`}>권리 정보</PaperTitle>
            <fieldset>
              <legend className="field-label">곡 유형</legend>
              <div className="grid gap-2">
                {(
                  [
                    ["ai", "AI 도구로 만든 곡"],
                    ["original", "직접 만든 자작곡"],
                    ["licensed", "이용허락 받은 곡"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex min-h-[44px] items-center gap-3 rounded-md border-[1.5px] border-ink px-3">
                    <input type="radio" name="origin" className="h-5 w-5 accent-[var(--c-red)]" checked={form.origin === k} onChange={() => set("origin", k)} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {form.origin === "ai" && (
              <div className="mt-4 grid gap-3">
                <div>
                  <label htmlFor={`${uid}-aiTool`} className="field-label">
                    사용한 AI 도구
                  </label>
                  <input id={`${uid}-aiTool`} className="input" maxLength={60} value={form.aiTool} onChange={(e) => set("aiTool", e.target.value)} {...inv("aiTool")} data-testid="ai-tool" />
                  {err("aiTool")}
                </div>
                <div>
                  <label htmlFor={`${uid}-aiPlan`} className="field-label">
                    생성 당시 플랜
                  </label>
                  <input id={`${uid}-aiPlan`} className="input" maxLength={80} placeholder="예: 유료 플랜(상업적 이용 허용)" value={form.aiPlan} onChange={(e) => set("aiPlan", e.target.value)} {...inv("aiPlan")} data-testid="ai-plan" />
                  {err("aiPlan")}
                  <p className="field-hint">무료 플랜으로 만든 곡은 상업적 이용이 막혀 있는 경우가 많아요. 약관을 확인해 주세요.</p>
                </div>
              </div>
            )}
            <label htmlFor={`${uid}-licenseNote`} className="field-label mt-4">
              {form.origin === "licensed" ? "이용허락 내용" : "추가 권리 메모 (선택)"}
            </label>
            <textarea id={`${uid}-licenseNote`} className="input min-h-[88px]" maxLength={1000} value={form.licenseNote} onChange={(e) => set("licenseNote", e.target.value)} {...inv("licenseNote")} />
            {err("licenseNote")}

            <label className="mt-4 flex min-h-[44px] items-center gap-3 text-[15px] font-semibold">
              <input type="checkbox" className="h-6 w-6 accent-[var(--c-red)]" checked={form.coverOpen} onChange={(e) => set("coverOpen", e.target.checked)} />
              SNS 커버를 받을게요 (원곡 크레딧 표기 조건)
            </label>
          </Paper>

          <Paper aria-labelledby={`${uid}-confirm`}>
            <PaperTitle id={`${uid}-confirm`}>확인</PaperTitle>
            <label className="flex items-start gap-3 text-[15px]">
              <input id={`${uid}-rightsAgree`} type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--c-red)]" checked={form.rightsAgree} onChange={(e) => set("rightsAgree", e.target.checked)} {...inv("rightsAgree")} data-testid="rights-agree" />
              <span>이 곡을 등록하고 커버를 허락할 권리가 나에게 있어요. 진술이 사실과 다르면 게시가 중단될 수 있어요.</span>
            </label>
            {err("rightsAgree")}
            <p className="field-hint mt-3">권리 확인이 끝나기 전까지 곡은 공개 목록에 나오지 않아요.</p>
            {formError && (
              <p className="field-error mt-3" role="alert" data-testid="upload-error">
                {formError}
              </p>
            )}
            <button type="submit" className="btn-cta mt-4 w-full" disabled={audio.busy || mr.busy || busy} data-testid="submit-song">
              {busy ? <><Loader2 aria-hidden size={16} className="spin" /> 서버에서 검사·등록하는 중…</> : "무료로 등록"}
            </button>
          </Paper>
        </div>
      </form>
    </PageScreen>
  );
}

function FileResult({ busy, error, file, testId }: { busy: boolean; error: string; file: Checked | null; testId?: string }) {
  if (busy)
    return (
      <p className="field-hint flex items-center gap-2" role="status">
        <Loader2 aria-hidden size={16} className="spin" /> 파일을 검사하고 있어요…
      </p>
    );
  if (error)
    return (
      <p className="field-error" role="alert" data-testid={testId}>
        {error}
      </p>
    );
  if (!file) return null;
  return (
    <div className="mt-2 rounded-md border border-ink bg-paper p-2.5 text-[13px]" role="status" data-testid={testId}>
      <p className="font-bold">
        {file.name} ({file.kind.toUpperCase()}, {(file.size / 1024 / 1024).toFixed(1)}MB) 검사 통과
      </p>
      {file.sha256 ? <p className="break-all font-mono">SHA-256 {file.sha256}</p> : <p>SHA-256과 중복 여부는 등록할 때 서버가 확인해요.</p>}
      {file.duplicate && (
        <p className="mt-1 font-semibold text-danger-ink" data-testid="dup-warning">
          같은 파일이 이미 등록돼 있어요{file.duplicateOf ? <>(&lsquo;{file.duplicateOf}&rsquo;)</> : ""}. 등록은 가능하지만 운영자 검토로 넘어가요. 권리 판정은 아니에요.
        </p>
      )}
    </div>
  );
}
