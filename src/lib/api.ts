"use client";

/**
 * 브라우저 → SINGIT API 호출. 응답 형식 { ok, data } / { ok: false, error }.
 * 상태를 바꾸는 요청에는 CSRF 토큰(쿠키 값을 헤더로 다시 보냄)을 붙인다.
 */
export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

const CSRF_COOKIE = "singit_csrf";

function readCookie(name: string): string {
  const m = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : "";
}

let csrfPromise: Promise<string> | null = null;
async function csrfToken(): Promise<string> {
  const existing = readCookie(CSRF_COOKIE);
  if (existing) return existing;
  csrfPromise ??= fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
    .then(() => readCookie(CSRF_COOKIE))
    .finally(() => {
      csrfPromise = null;
    });
  return csrfPromise;
}

export interface ApiInit {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const method = init.method ?? (init.json !== undefined || init.form ? "POST" : "GET");
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["x-csrf-token"] = await csrfToken();
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body, credentials: "same-origin", cache: "no-store", signal: init.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiClientError(0, "NETWORK", "서버에 연결하지 못했어요. 네트워크 연결을 확인하고 다시 시도해 주세요.");
  }
  let payload: { ok?: boolean; data?: T; error?: { code: string; message: string; fields?: Record<string, string> } } | null = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok || !payload?.ok) {
    const err = payload?.error;
    throw new ApiClientError(
      res.status,
      err?.code ?? "HTTP_" + res.status,
      err?.message ?? (res.status === 413 ? "파일이 너무 커요." : "잠시 후 다시 시도해 주세요."),
      err?.fields ?? {},
    );
  }
  return payload.data as T;
}

/** 오류를 화면용 문장으로 */
export function errorText(e: unknown): string {
  if (e instanceof ApiClientError) return e.message;
  return "잠시 후 다시 시도해 주세요.";
}
