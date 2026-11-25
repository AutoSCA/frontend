import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  apiDeleteAccount,
  apiGetMe,
  apiLogin,
  apiLogout,
  apiSignUp,
  type DeleteAccountPayload,
  type LoginPayload,
  type SignUpPayload,
} from '../api/auth';
import type { AuthUser } from '../types';

const STORAGE_KEY_EMAIL = 'email';
const STORAGE_KEY_ROLE = 'role';
const LEGACY_STORAGE_KEYS = ['autosca_auth_hint', 'autosca_auth_user'] as const;

function cleanupLegacyAuthStorage(): void {
  try {
    LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));

    const legacySavedEmail = localStorage.getItem('autosca_remembered_email')?.trim();
    if (legacySavedEmail !== undefined) {
      localStorage.removeItem('autosca_remembered_email');
      if (legacySavedEmail && !localStorage.getItem('saved_email')) {
        localStorage.setItem('saved_email', legacySavedEmail);
      }
    }

    const legacyTranslate = localStorage.getItem('autosca_auto_translate');
    if (legacyTranslate !== null) {
      localStorage.removeItem('autosca_auto_translate');
      if (localStorage.getItem('translate') === null) {
        localStorage.setItem('translate', legacyTranslate);
      }
    }

    const legacyCols = localStorage.getItem('autosca_report_col_widths_v5');
    if (legacyCols !== null) {
      localStorage.removeItem('autosca_report_col_widths_v5');
      if (!localStorage.getItem('report_col_widths')) {
        const parsed = JSON.parse(legacyCols) as {
          vulnerabilities?: Record<string, unknown>;
          packages?: Record<string, unknown>;
        } | null;
        const hasAny =
          (parsed?.vulnerabilities && Object.keys(parsed.vulnerabilities).length > 0) ||
          (parsed?.packages && Object.keys(parsed.packages).length > 0);
        if (hasAny) {
          localStorage.setItem('report_col_widths', JSON.stringify(parsed));
        }
      }
    }
  } catch {
    // ignore storage failures
  }
}

function readCachedUserHint(): AuthUser | null {
  try {
    const rawEmail = localStorage.getItem(STORAGE_KEY_EMAIL)?.trim().toLowerCase() || '';
    if (!rawEmail) return null;
    const rawRole = localStorage.getItem(STORAGE_KEY_ROLE);
    const parsedRole = rawRole !== null && rawRole.trim() !== '' ? Number(rawRole) : 0;
    return {
      email: rawEmail,
      name: rawEmail.split('@')[0]?.trim() || rawEmail,
      role: Number.isFinite(parsedRole) ? parsedRole : 0,
    };
  } catch {
    return null;
  }
}

function writeCachedUserHint(user: AuthUser | null): void {
  try {
    if (user) {
      localStorage.setItem(STORAGE_KEY_EMAIL, user.email);
      localStorage.setItem(STORAGE_KEY_ROLE, String(user.role));
    } else {
      localStorage.removeItem(STORAGE_KEY_EMAIL);
      localStorage.removeItem(STORAGE_KEY_ROLE);
    }
  } catch {
    // ignore storage quota/privacy mode failures
  }
}

function isSameAuthUser(a: AuthUser | null, b: AuthUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.email === b.email && a.name === b.name && a.role === b.role;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  signUp: (payload: SignUpPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  deleteAccount: (payload: DeleteAccountPayload) => Promise<void>;
  clearAuthState: () => void;
  refreshSession: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(readCachedUserHint);
  const [loading, setLoading] = useState(true);

  const applyVerifiedUser = useCallback((next: AuthUser | null) => {
    writeCachedUserHint(next);
    setUser((prev) => (isSameAuthUser(prev, next) ? prev : next));
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const me = await apiGetMe();
      applyVerifiedUser(me);
      return me;
    } catch {
      return null;
    }
  }, [applyVerifiedUser]);

  useEffect(() => {
    let cancelled = false;
    cleanupLegacyAuthStorage();

    apiGetMe()
      .then((me) => {
        if (!cancelled) applyVerifiedUser(me);
      })
      .catch(() => {
        // Keep current state on transient network failure
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_EMAIL || e.key === STORAGE_KEY_ROLE || e.key === null) {
        setUser(readCachedUserHint());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorage);
    };
  }, [applyVerifiedUser]);

  const login = useCallback(async (payload: LoginPayload) => {
    const nextUser = await apiLogin(payload);
    applyVerifiedUser(nextUser);
    return nextUser;
  }, [applyVerifiedUser]);

  const signUp = useCallback(async (payload: SignUpPayload) => {
    return apiSignUp(payload);
  }, []);

  const logout = useCallback(async () => {
    await apiLogout();
    applyVerifiedUser(null);
  }, [applyVerifiedUser]);

  const deleteAccount = useCallback(async (payload: DeleteAccountPayload) => {
    const currentEmail = user?.email?.trim().toLowerCase() || '';
    await apiDeleteAccount(payload);
    try {
      const savedEmail = localStorage.getItem('saved_email')?.trim().toLowerCase();
      if (currentEmail && savedEmail === currentEmail) {
        localStorage.removeItem('saved_email');
      }
    } catch {
      // ignore storage failures
    }
    applyVerifiedUser(null);
  }, [user, applyVerifiedUser]);

  const clearAuthState = useCallback(() => {
    applyVerifiedUser(null);
  }, [applyVerifiedUser]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, signUp, logout, deleteAccount, clearAuthState, refreshSession }),
    [user, loading, login, signUp, logout, deleteAccount, clearAuthState, refreshSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
