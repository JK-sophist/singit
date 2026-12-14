/** API 오류. message는 사용자에게 그대로 보여 줄 한국어 문장이다(내부 정보 금지). */
export type FieldErrors = Record<string, string>;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: FieldErrors,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, fields?: FieldErrors) => new ApiError(400, "BAD_REQUEST", message, fields);
export const unauthorized = (message = "로그인이 필요해요.") => new ApiError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "이 작업을 할 권한이 없어요.") => new ApiError(403, "FORBIDDEN", message);
export const notFound = (message = "찾을 수 없어요.") => new ApiError(404, "NOT_FOUND", message);
export const conflict = (message: string, fields?: FieldErrors) => new ApiError(409, "CONFLICT", message, fields);
