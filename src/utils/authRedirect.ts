import { appConfig } from '../config';

const STORAGE_KEY_POST_LOGIN_REDIRECT = 'autosca_post_login_redirect';

function getAllowedExternalOrigin(): string | null {
  try {
    const parsed = new URL(appConfig.site.communityUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizeAllowedRedirectUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const allowedOrigin = getAllowedExternalOrigin();
  if (!allowedOrigin) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.origin !== allowedOrigin) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function capturePostLoginRedirect(searchParams: URLSearchParams): string | null {
  const fromQuery = normalizeAllowedRedirectUrl(
    searchParams.get('redirect') || searchParams.get('returnUrl')
  );
  const fromReferrer =
    typeof document !== 'undefined' ? normalizeAllowedRedirectUrl(document.referrer) : null;
  const candidate = fromQuery || fromReferrer;

  if (candidate) {
    try {
      sessionStorage.setItem(STORAGE_KEY_POST_LOGIN_REDIRECT, candidate);
    } catch {
      // ignore storage failures
    }
    return candidate;
  }

  try {
    return normalizeAllowedRedirectUrl(sessionStorage.getItem(STORAGE_KEY_POST_LOGIN_REDIRECT));
  } catch {
    return null;
  }
}

export function consumePostLoginRedirect(): string | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(STORAGE_KEY_POST_LOGIN_REDIRECT);
    sessionStorage.removeItem(STORAGE_KEY_POST_LOGIN_REDIRECT);
  } catch {
    return null;
  }
  return normalizeAllowedRedirectUrl(raw);
}

export function clearPostLoginRedirect(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY_POST_LOGIN_REDIRECT);
  } catch {
    // ignore storage failures
  }
}
