import { API_ENDPOINTS } from '../constants/api';
import { t } from '../locales';
import type { AuthUser } from '../types';

export type AuthOtpPurpose = 'signup' | 'reset';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface SendVerificationCodePayload {
  email: string;
  purpose?: AuthOtpPurpose;
}

export interface SendVerificationCodeResult {
  expiresInSec: number;
}

export interface VerifyEmailCodePayload {
  email: string;
  code: string;
  purpose?: AuthOtpPurpose;
}

export interface VerifyEmailCodeResult {
  verificationToken: string;
}

export interface SignUpPayload {
  email: string;
  password: string;
  verificationToken: string;
  name?: string;
}

export interface ResetPasswordPayload {
  email: string;
  password: string;
  verificationToken: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface DeleteAccountPayload {
  password: string;
}

interface AuthApiEnvelope {
  result?: boolean;
  code?: string;
  data?: unknown;
  error?: string;
  retry_after?: number;
  authenticated?: boolean;
  expires_in?: number;
  verification_token?: string;
  email?: string;
  role?: number;
}

export class AuthApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
  }
}

export const VERIFICATION_CODE_TTL_SEC = 180;

function fallbackNameFromEmail(email: string): string {
  const local = email.split('@')[0]?.trim();
  return local || email;
}

async function parseAuthResponse(res: Response): Promise<AuthApiEnvelope | null> {
  try {
    return (await res.json()) as AuthApiEnvelope;
  } catch {
    return null;
  }
}

function getResponseCode(data: AuthApiEnvelope | null): string | undefined {
  return typeof data?.code === 'string' && data.code.trim() ? data.code.trim() : undefined;
}

/**
 * 로그인 및 HttpOnly 세션 쿠키 발급 (POST /autosca-post-auth-login)
 */
export async function apiLogin(payload: LoginPayload): Promise<AuthUser> {
  const email = payload.email.trim().toLowerCase();
  const res = await fetch(API_ENDPOINTS.POST_AUTH_LOGIN, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: payload.password,
    }),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    const code = getResponseCode(data);
    let message: string;
    if (res.status === 429) {
      if (code === 'LOGIN_LOCKED' && typeof data?.retry_after === 'number' && data.retry_after > 0) {
        const minutes = Math.max(1, Math.ceil(data.retry_after / 60));
        message = t('auth.errors.loginLocked', { minutes });
      } else {
        message = t('auth.errors.tooManyRequests');
      }
    } else if (res.status === 401) {
      message = t('auth.errors.invalidCredentials');
    } else if (res.status === 400) {
      message = t('auth.errors.invalidInput');
    } else {
      message = t('api.postAuthLoginFailed', { status: res.status });
    }
    throw new AuthApiError(message, res.status, code);
  }

  const resolvedEmail =
    typeof data.email === 'string' && data.email.trim() ? data.email.trim().toLowerCase() : email;

  return {
    email: resolvedEmail,
    name: fallbackNameFromEmail(resolvedEmail),
    role: Number(data.role ?? 0),
  };
}

/**
 * 현재 HttpOnly 세션 쿠키 기준 로그인 상태 복원 (GET /autosca-get-auth-me)
 */
export async function apiGetMe(): Promise<AuthUser | null> {
  const res = await fetch(API_ENDPOINTS.GET_AUTH_ME, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result || !data.authenticated || typeof data.email !== 'string') {
    return null;
  }

  const resolvedEmail = data.email.trim().toLowerCase();
  if (!resolvedEmail) return null;

  return {
    email: resolvedEmail,
    name: fallbackNameFromEmail(resolvedEmail),
    role: Number(data.role ?? 0),
  };
}

/**
 * 서버 세션 폐기 및 HttpOnly 쿠키 삭제 (POST /autosca-post-auth-logout)
 */
export async function apiLogout(): Promise<void> {
  const res = await fetch(API_ENDPOINTS.POST_AUTH_LOGOUT, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    throw new AuthApiError(
      t('api.postAuthLogoutFailed', { status: res.status }),
      res.status,
      getResponseCode(data)
    );
  }
}

/**
 * 이메일 인증번호 발송 (POST /autosca-post-auth-send-code)
 */
export async function apiSendVerificationCode(
  payload: SendVerificationCodePayload
): Promise<SendVerificationCodeResult> {
  const email = payload.email.trim().toLowerCase();
  const body: Record<string, string> = { email };
  if (payload.purpose) body.purpose = payload.purpose;

  const res = await fetch(API_ENDPOINTS.POST_AUTH_SEND_CODE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    const code = getResponseCode(data);
    const message =
      res.status === 400
        ? t('auth.validation.emailInvalid')
        : res.status === 429
          ? t('auth.errors.tooManyRequests')
          : t('api.postAuthSendCodeFailed', { status: res.status });
    throw new AuthApiError(message, res.status, code);
  }

  const expiresInSec =
    typeof data.expires_in === 'number' && data.expires_in > 0
      ? data.expires_in
      : VERIFICATION_CODE_TTL_SEC;

  return { expiresInSec };
}

/**
 * 이메일 인증번호 검증 (POST /autosca-post-auth-verify-code)
 */
export async function apiVerifyEmailCode(
  payload: VerifyEmailCodePayload
): Promise<VerifyEmailCodeResult> {
  const email = payload.email.trim().toLowerCase();
  const code = payload.code.trim();
  const body: Record<string, string> = { email, code };
  if (payload.purpose) body.purpose = payload.purpose;

  const res = await fetch(API_ENDPOINTS.POST_AUTH_VERIFY_CODE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result || typeof data.verification_token !== 'string' || !data.verification_token) {
    const errCode = getResponseCode(data);
    const message =
      res.status === 429
        ? t('auth.errors.verifyAttemptsExceeded')
        : res.status === 400
          ? t('auth.errors.invalidOrExpiredCode')
          : t('api.postAuthVerifyCodeFailed', { status: res.status });
    throw new AuthApiError(message, res.status, errCode);
  }

  return {
    verificationToken: data.verification_token,
  };
}

/**
 * 회원가입 완료 (POST /autosca-post-auth-signup)
 */
export async function apiSignUp(payload: SignUpPayload): Promise<AuthUser> {
  const email = payload.email.trim().toLowerCase();
  const res = await fetch(API_ENDPOINTS.POST_AUTH_SIGNUP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: payload.password,
      verification_token: payload.verificationToken,
    }),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    const code = getResponseCode(data);
    const message =
      res.status === 401
        ? t('auth.errors.verificationExpired')
        : res.status === 409
          ? t('auth.errors.signupConflict')
          : res.status === 400
            ? t('auth.validation.passwordComplexity')
            : t('api.postAuthSignupFailed', { status: res.status });
    throw new AuthApiError(message, res.status, code);
  }

  const createdEmail =
    typeof data.email === 'string' && data.email.trim() ? data.email.trim().toLowerCase() : email;
  const name = payload.name?.trim() || fallbackNameFromEmail(createdEmail);

  return {
    email: createdEmail,
    name,
    role: 0,
  };
}

/**
 * 비밀번호 재설정 완료 (POST /autosca-post-auth-reset-password)
 */
export async function apiResetPassword(payload: ResetPasswordPayload): Promise<void> {
  const email = payload.email.trim().toLowerCase();
  const res = await fetch(API_ENDPOINTS.POST_AUTH_RESET_PASSWORD, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: payload.password,
      verification_token: payload.verificationToken,
    }),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    const code = getResponseCode(data);
    const message =
      res.status === 401
        ? t('auth.errors.verificationExpired')
        : res.status === 400
          ? t('auth.validation.passwordComplexity')
          : t('api.postAuthResetPasswordFailed', { status: res.status });
    throw new AuthApiError(message, res.status, code);
  }
}

/**
 * 로그인 상태 비밀번호 변경 (POST /autosca-post-auth-change-password)
 */
export async function apiChangePassword(payload: ChangePasswordPayload): Promise<void> {
  const res = await fetch(API_ENDPOINTS.POST_AUTH_CHANGE_PASSWORD, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      current_password: payload.currentPassword,
      new_password: payload.newPassword,
    }),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    const code = getResponseCode(data);
    const message =
      res.status === 401 || code === 'UNAUTHORIZED'
        ? t('auth.toast.sessionExpired')
        : code === 'CURRENT_PASSWORD_REQUIRED'
          ? t('settings.password.currentRequired')
          : code === 'WEAK_PASSWORD'
            ? t('auth.validation.passwordComplexity')
            : code === 'SAME_PASSWORD'
              ? t('settings.password.sameAsCurrent')
              : res.status === 403 || code === 'INVALID_PASSWORD'
                ? t('auth.errors.invalidCurrentPassword')
                : res.status === 400
                  ? t('auth.validation.passwordComplexity')
                  : t('api.postAuthChangePasswordFailed', { status: res.status });
    throw new AuthApiError(message, res.status, code);
  }
}

/**
 * 회원 탈퇴 및 계정·데이터 영구 삭제 (POST /autosca-post-auth-delete-account)
 */
export async function apiDeleteAccount(payload: DeleteAccountPayload): Promise<void> {
  const res = await fetch(API_ENDPOINTS.POST_AUTH_DELETE_ACCOUNT, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      password: payload.password,
    }),
  });

  const data = await parseAuthResponse(res);
  if (!res.ok || !data?.result) {
    const code = getResponseCode(data);
    const serverMessage = typeof data?.data === 'string' && data.data.trim() ? data.data.trim() : '';
    const message =
      res.status === 401 || code === 'UNAUTHORIZED'
        ? t('auth.toast.sessionExpired')
        : res.status === 409 || code === 'ACTIVE_JOBS_EXIST'
          ? serverMessage || t('settings.deleteAccount.blockedByBoth')
          : code === 'PASSWORD_REQUIRED'
            ? t('auth.validation.passwordRequired')
            : res.status === 403 || code === 'INVALID_PASSWORD'
              ? t('auth.errors.invalidPassword')
              : res.status === 400
                ? t('auth.validation.passwordRequired')
                : t('api.postAuthDeleteAccountFailed', { status: res.status });
    throw new AuthApiError(message, res.status, code);
  }
}
