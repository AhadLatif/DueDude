/**
 * Thrown by auth, membership, and quota guards so Server Actions can separate expected
 * 401/403/404/409/429 rejections from unexpected DB crashes and return a safe UI message.
 */
export type AuthGuardErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN_NOT_GROUP_MEMBER"
  | "FORBIDDEN_NOT_GROUP_OWNER"
  | "FORBIDDEN_GROUP_ID_MISMATCH"
  | "NOT_FOUND"
  | "CONFLICT"
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED";

export type AuthGuardHttpStatus = 401 | 403 | 404 | 409 | 429;

export class AuthGuardError extends Error {
  public readonly code: AuthGuardErrorCode;
  public readonly status: AuthGuardHttpStatus;

  constructor(
    code: AuthGuardErrorCode,
    status: AuthGuardHttpStatus,
    message: string,
  ) {
    super(message);
    this.name = "AuthGuardError";
    this.code = code;
    this.status = status;
    Object.setPrototypeOf(this, AuthGuardError.prototype);
  }
}
