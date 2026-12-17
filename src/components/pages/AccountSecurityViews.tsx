"use client";

/** 비밀번호 재설정(메일 링크)과 회원 탈퇴. 입력은 비제어: 제출할 때 화면에 보이는 값을 그대로 읽는다 */
import Link from "next/link";
import { useEffect, useId, useState, type InputHTMLAttributes } from "react";
import { ApiClientError, apiFetch, errorText } from "@/lib/api";
import { useStore } from "@/lib/store";
import { LoadingScreen, LoginRequired, PageScreen, Paper } from "../ui";

type Errors = Record<string, string>;

function Field({ id, name, label, error, hint, ...props }: { id: string; name: string; label: string; error?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="mb-3">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input id={id} name={name} className="input" aria-invalid={!!error} aria-describedby={`${id}-err${hint ? ` ${id}-hint` : ""}`} {...props} />
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      <p id={`${id}-err`} className="field-error" role="alert">
        {error}
      </p>
    </div>
  );
}

/** 제출 공통: 오류를 항목별로 나눠 보여 주고 첫 오류 항목으로 옮긴다 */
function useSubmit(uid: string) {
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const fail = (e: Errors) => {
    setErrors(e);
    const first = Object.keys(e).find((k) => k !== "form");
    if (first) document.getElementById(`${uid}-${first}`)?.focus();
  };
  const run = async (check: Errors, action: () => Promise<void>) => {
    if (busy) return;
    if (Object.keys(check).length) return fail(check);
    setErrors({});
    setBusy(true);
    try {
      await action();
    } catch (e) {
      const fields = e instanceof ApiClientError ? e.fields : {};
      const known = Object.keys(fields).length > 0 && Object.keys(fields).every((k) => document.getElementById(`${uid}-${k}`));
      fail(known ? fields : { form: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return { errors, busy, run };
}

/* ---------- 비밀번호 재설정 ---------- */
const tokenFromHash = () => new URLSearchParams(window.location.hash.slice(1)).get("token");

export function PasswordResetView() {
  const hydrated = useStore((s) => s.hydrated);
  if (!hydrated) return <LoadingScreen />;
  return <PasswordReset />;
}

function PasswordReset() {
  // 브라우저에서만 그려진다(hydrated 이후). 토큰은 읽은 뒤 주소창·방문 기록에서 지운다
  const [token, setToken] = useState(tokenFromHash);
  useEffect(() => {
    const strip = () => window.history.replaceState(window.history.state, "", window.location.pathname);
    if (tokenFromHash()) strip();
    const onHash = () => {
      const t = tokenFromHash();
      if (!t) return;
      setToken(t);
      strip();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return token ? <NewPassword key={token} token={token} onRetry={() => setToken(null)} /> : <RequestReset />;
}

function RequestReset() {
  const uid = useId();
  const mailReady = useStore((s) => s.mailReady);
  const [sent, setSent] = useState(false);
  const { errors, busy, run } = useSubmit(uid);
  if (!mailReady) {
    return (
      <PageScreen title="비밀번호 재설정">
        <Paper>
          <p className="text-[16px] font-semibold" data-testid="reset-unavailable">
            재설정 메일은 아직 준비 중이에요. 지금은 비밀번호를 새로 정할 수 없어요.
          </p>
          <Link href="/login" className="btn-key mt-3 w-full">
            로그인으로 돌아가기
          </Link>
        </Paper>
      </PageScreen>
    );
  }
  if (sent) {
    return (
      <PageScreen title="메일을 확인하세요">
        <Paper>
          <p className="text-[16px] font-semibold" role="status" data-testid="reset-sent">
            가입한 이메일이 맞다면 재설정 주소를 보냈어요. 30분 안에 열어 주세요.
          </p>
          <p className="field-hint mt-2">메일이 없으면 스팸함과 이메일 철자를 확인한 뒤 다시 요청해 주세요.</p>
          <button type="button" className="btn-key mt-3 w-full" onClick={() => setSent(false)}>
            다시 요청하기
          </button>
        </Paper>
      </PageScreen>
    );
  }
  return (
    <PageScreen title="비밀번호 재설정" meta="가입한 이메일로 새 비밀번호를 정할 수 있는 주소를 보내 드려요.">
      <Paper
        as="form"
        noValidate
        aria-label="비밀번호 재설정 메일 요청"
        onSubmit={(e: React.FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
          void run(email ? {} : { email: "이메일을 입력하세요." }, async () => {
            await apiFetch("/api/auth/password-reset/request", { json: { email } });
            setSent(true);
          });
        }}
      >
        <Field id={`${uid}-email`} name="email" label="이메일" type="email" inputMode="email" autoComplete="email" maxLength={254} error={errors.email} data-testid="reset-email" />
        {errors.form && (
          <p className="field-error mb-3" role="alert" data-testid="reset-error">
            {errors.form}
          </p>
        )}
        <button type="submit" className="btn-cta w-full" disabled={busy} data-testid="reset-request">
          {busy ? "보내는 중…" : "재설정 메일 받기"}
        </button>
      </Paper>
    </PageScreen>
  );
}

function NewPassword({ token, onRetry }: { token: string; onRetry: () => void }) {
  const uid = useId();
  const setMe = useStore((s) => s.setMe);
  const [done, setDone] = useState(false);
  const { errors, busy, run } = useSubmit(uid);
  if (done) {
    return (
      <PageScreen title="비밀번호를 바꿨어요">
        <Paper>
          <p className="text-[16px] font-semibold" role="status" data-testid="reset-done">
            모든 기기에서 로그아웃됐어요. 새 비밀번호로 로그인해 주세요.
          </p>
          <Link href="/login" className="btn-cta mt-3 w-full">
            로그인
          </Link>
        </Paper>
      </PageScreen>
    );
  }
  return (
    <PageScreen title="새 비밀번호" meta="바꾸면 모든 기기에서 로그아웃돼요.">
      <Paper
        as="form"
        noValidate
        aria-label="새 비밀번호 저장"
        onSubmit={(e: React.FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const password = String(f.get("password") ?? "");
          const check: Errors = password.length < 10 ? { password: "비밀번호는 10자 이상이어야 해요." } : password !== f.get("again") ? { again: "두 비밀번호가 서로 달라요." } : {};
          void run(check, async () => {
            await apiFetch("/api/auth/password-reset/confirm", { json: { token, password } });
            setDone(true);
            await setMe(null);
          });
        }}
      >
        <Field id={`${uid}-password`} name="password" label="새 비밀번호" type="password" autoComplete="new-password" maxLength={128} hint="10자 이상. 아이디나 이메일이 들어간 비밀번호는 쓸 수 없어요." error={errors.password} data-testid="reset-password" />
        <Field id={`${uid}-again`} name="again" label="새 비밀번호 확인" type="password" autoComplete="new-password" maxLength={128} error={errors.again} data-testid="reset-again" />
        {errors.form && (
          <div className="mb-3">
            <p className="field-error" role="alert" data-testid="reset-error">
              {errors.form}
            </p>
            <button type="button" className="btn-key mt-2 w-full" onClick={onRetry}>
              재설정 메일 다시 요청하기
            </button>
          </div>
        )}
        <button type="submit" className="btn-cta w-full" disabled={busy} data-testid="reset-save">
          {busy ? "저장하는 중…" : "새 비밀번호 저장"}
        </button>
      </Paper>
    </PageScreen>
  );
}

/* ---------- 회원 탈퇴 ---------- */
export function WithdrawView() {
  const uid = useId();
  const hydrated = useStore((s) => s.hydrated);
  const me = useStore((s) => s.me);
  const setMe = useStore((s) => s.setMe);
  const [done, setDone] = useState(false);
  const { errors, busy, run } = useSubmit(uid);

  if (!hydrated) return <LoadingScreen />;
  if (done && !me) {
    return (
      <PageScreen title="탈퇴했어요" back={false}>
        <Paper>
          <p className="text-[16px] font-semibold" role="status" data-testid="withdraw-done">
            계정 정보를 지웠어요. 그동안 이용해 주셔서 고마워요.
          </p>
          <Link href="/" className="btn-cta mt-3 w-full">
            홈으로
          </Link>
        </Paper>
      </PageScreen>
    );
  }
  if (!me) {
    return (
      <PageScreen title="회원 탈퇴">
        <LoginRequired next="/my/withdraw">탈퇴하려면 먼저 로그인하세요.</LoginRequired>
      </PageScreen>
    );
  }
  return (
    <PageScreen title="회원 탈퇴" meta="탈퇴하면 되돌릴 수 없어요. 아래 내용을 먼저 확인해 주세요.">
      <Paper
        as="form"
        noValidate
        aria-label="회원 탈퇴"
        onSubmit={(e: React.FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const password = String(f.get("password") ?? "");
          const check: Errors = { ...(password ? {} : { password: "비밀번호를 입력하세요." }), ...(f.get("confirm") ? {} : { confirm: "안내를 읽고 동의해 주세요." }) };
          void run(check, async () => {
            await apiFetch("/api/me/withdraw", { json: { password, confirm: true } });
            setDone(true);
            await setMe(null);
          });
        }}
      >
        <ul className="mb-4 list-disc space-y-1.5 pl-5 text-[15px]">
          <li>이름, 이메일, 아이디, 소개, 비밀번호, 예약 목록, 알림을 지워요.</li>
          <li>내 곡은 모두 비공개가 되고, 끝나지 않은 내 챌린지는 취소돼요. 곡 파일과 가사는 서버에 남아요.</li>
          <li>
            내가 등록한 커버는 ‘탈퇴한 회원’ 이름으로 계속 보여요. 영상 주소와 한마디도 그대로라서 SNS 계정으로 누구인지 알 수 있어요. 원하지 않으면 SNS에서 영상을 지우거나 비공개로 바꿔 주세요.
          </li>
          <li>신고와 권리 확인 같은 처리 기록은 지우지 않아요. 기록에는 처리 당시 이름이 남지만, 화면에는 ‘탈퇴한 회원’으로만 나와요.</li>
        </ul>
        <Field id={`${uid}-password`} name="password" label="비밀번호 확인" type="password" autoComplete="current-password" maxLength={128} error={errors.password} data-testid="withdraw-password" />
        <label htmlFor={`${uid}-confirm`} className="flex min-h-[44px] items-center gap-3 text-[15px] font-semibold">
          <input id={`${uid}-confirm`} name="confirm" type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--c-red)]" aria-invalid={!!errors.confirm} aria-describedby={`${uid}-confirm-err`} data-testid="withdraw-confirm" />
          되돌릴 수 없다는 것을 확인했어요.
        </label>
        <p id={`${uid}-confirm-err`} className="field-error mb-3" role="alert">
          {errors.confirm}
        </p>
        {errors.form && (
          <p className="field-error mb-3" role="alert" data-testid="withdraw-error">
            {errors.form}
          </p>
        )}
        <div className="grid gap-2">
          <button type="submit" className="btn-key w-full" disabled={busy} data-testid="withdraw-submit">
            {busy ? "처리하는 중…" : "탈퇴하기"}
          </button>
          <Link href="/my" className="btn-cta w-full">
            계속 이용하기
          </Link>
        </div>
      </Paper>
    </PageScreen>
  );
}
