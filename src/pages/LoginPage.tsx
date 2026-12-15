import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthApiError } from '../api/auth';
import { AuthShell } from '../components/AuthShell';
import { CheckboxCheckIcon, EyeIcon, EyeSlashIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { capturePostLoginRedirect, consumePostLoginRedirect } from '../utils/authRedirect';

const STORAGE_KEY_SAVED_EMAIL = 'saved_email';
const LEGACY_STORAGE_KEY_REMEMBERED_EMAIL = 'autosca_remembered_email';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type LoginErrorField = 'email' | 'password';

function readRememberedEmail(): string {
  try {
    const current = localStorage.getItem(STORAGE_KEY_SAVED_EMAIL)?.trim() || '';
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY_REMEMBERED_EMAIL)?.trim() || '';
    if (legacy) {
      localStorage.removeItem(LEGACY_STORAGE_KEY_REMEMBERED_EMAIL);
      if (!current) {
        localStorage.setItem(STORAGE_KEY_SAVED_EMAIL, legacy);
        return legacy;
      }
    }
    return current;
  } catch {
    return '';
  }
}

function writeRememberedEmail(email: string | null): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY_REMEMBERED_EMAIL);
    if (email) {
      localStorage.setItem(STORAGE_KEY_SAVED_EMAIL, email);
    } else {
      localStorage.removeItem(STORAGE_KEY_SAVED_EMAIL);
    }
  } catch {
    // ignore storage failures
  }
}

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const savedEmail = readRememberedEmail();

  const { user, loading: authLoading, login } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [email, setEmail] = useState(savedEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberAccount, setRememberAccount] = useState(Boolean(savedEmail));
  const [errorField, setErrorField] = useState<LoginErrorField | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const redirectedRef = useRef(false);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const lastErrorsRef = useRef<Record<LoginErrorField, string>>({
    email: '',
    password: '',
  });

  if (errorField && errorMessage) {
    lastErrorsRef.current[errorField] = errorMessage;
  }

  const showEmailError = errorField === 'email' && Boolean(errorMessage);
  const showPasswordError = errorField === 'password' && Boolean(errorMessage);

  useEffect(() => {
    capturePostLoginRedirect(searchParams);
  }, [searchParams]);

  // Legacy /login?mode=signup link compatibility
  useEffect(() => {
    if (searchParams.get('mode') === 'signup') {
      navigate('/signup', { replace: true });
    }
  }, [searchParams, navigate]);

  useEffect(() => {
    if (!authLoading && user && !redirectedRef.current) {
      redirectedRef.current = true;
      const externalRedirect = consumePostLoginRedirect();
      if (externalRedirect) {
        window.location.replace(externalRedirect);
        return;
      }
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  const clearError = () => {
    if (errorField) setErrorField(null);
    if (errorMessage) setErrorMessage(null);
  };

  const setValidationError = (field: LoginErrorField, message: string) => {
    setErrorField(field);
    setErrorMessage(message);
    requestAnimationFrame(() => {
      if (field === 'email') {
        emailRef.current?.focus({ preventScroll: true });
      } else if (field === 'password') {
        passwordRef.current?.focus({ preventScroll: true });
      }
    });
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setValidationError('email', t('auth.validation.emailRequired'));
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setValidationError('email', t('auth.validation.emailInvalid'));
      return;
    }
    if (!password) {
      setValidationError('password', t('auth.validation.passwordRequired'));
      return;
    }

    clearError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const signedInUser = await login({ email: trimmedEmail, password });
      writeRememberedEmail(rememberAccount ? signedInUser.email : null);
      redirectedRef.current = true;
      const externalRedirect = consumePostLoginRedirect();
      if (externalRedirect) {
        window.location.replace(externalRedirect);
        return;
      }
      showToast(t('auth.toast.loginSuccess', { email: signedInUser.email }));
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof AuthApiError && (err.status === 400 || err.status === 401 || err.status === 429)) {
        setValidationError('password', err.message);
      } else {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      id="loginView"
      title={t('auth.loginTitle')}
      footer={
        <div className="cf-auth-links-stack">
          <div className="cf-auth-link-row">
            <span>{t('auth.switchToSignupPrompt')}</span>
            <button
              type="button"
              className="cf-auth-switch-link"
              disabled={submitting}
              onClick={() => navigate('/signup')}
            >
              {t('auth.switchToSignupLink')}
            </button>
          </div>
          <div className="cf-auth-link-row">
            <span>{t('auth.forgotPasswordPrompt')}</span>
            <button
              type="button"
              className="cf-auth-switch-link"
              disabled={submitting}
              onClick={() => navigate('/reset-password')}
            >
              {t('auth.forgotPasswordLink')}
            </button>
          </div>
        </div>
      }
    >
      <form className="cf-auth-form cf-auth-form--login" onSubmit={handleLoginSubmit} noValidate>
        <div className="cf-auth-field">
          <input
            ref={emailRef}
            id="authEmailInput"
            type="email"
            inputMode="email"
            className={`cf-auth-single-input${errorField === 'email' ? ' is-invalid' : ''}`}
            placeholder={t('auth.fields.emailPlaceholder')}
            aria-label={t('auth.fields.email')}
            autoComplete="email"
            spellCheck={false}
            autoFocus={!savedEmail}
            value={email}
            disabled={submitting}
            aria-invalid={errorField === 'email'}
            aria-describedby={errorField === 'email' ? 'authEmailError' : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError();
            }}
          />
          <div
            className={`cf-auth-error-collapse${showEmailError ? ' is-open' : ''}`}
            aria-hidden={!showEmailError}
          >
            <div className="cf-auth-error-collapse-inner">
              <p
                className="cf-auth-field-error"
                id="authEmailError"
                role={showEmailError ? 'alert' : undefined}
              >
                {lastErrorsRef.current.email}
              </p>
            </div>
          </div>
        </div>

        <div className="cf-auth-field">
          <div className="cf-auth-pw-wrap">
            <input
              ref={passwordRef}
              id="authPasswordInput"
              type={showPassword ? 'text' : 'password'}
              className={`cf-auth-single-input cf-auth-single-input--pw${
                errorField === 'password' ? ' is-invalid' : ''
              }`}
              placeholder={t('auth.fields.passwordPlaceholder')}
              aria-label={t('auth.fields.password')}
              autoComplete="current-password"
              autoFocus={Boolean(savedEmail)}
              value={password}
              disabled={submitting}
              aria-invalid={errorField === 'password'}
              aria-describedby={errorField === 'password' ? 'authPasswordError' : undefined}
              onChange={(e) => {
                setPassword(e.target.value);
                clearError();
              }}
            />
            <button
              type="button"
              className="cf-auth-pw-toggle"
              tabIndex={-1}
              title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? <EyeSlashIcon /> : <EyeIcon />}
            </button>
          </div>
          <div
            className={`cf-auth-error-collapse${showPasswordError ? ' is-open' : ''}`}
            aria-hidden={!showPasswordError}
          >
            <div className="cf-auth-error-collapse-inner">
              <p
                className="cf-auth-field-error"
                id="authPasswordError"
                role={showPasswordError ? 'alert' : undefined}
              >
                {lastErrorsRef.current.password}
              </p>
            </div>
          </div>
        </div>

        <label className="cf-auth-remember">
          <input
            type="checkbox"
            className="cf-auth-checkbox-input"
            checked={rememberAccount}
            disabled={submitting}
            onChange={(e) => {
              const checked = e.target.checked;
              setRememberAccount(checked);
              if (!checked) writeRememberedEmail(null);
            }}
          />
          <span className="cf-auth-checkbox-box" aria-hidden="true">
            <CheckboxCheckIcon className="cf-auth-checkbox-icon" />
          </span>
          <span>{t('auth.rememberAccount')}</span>
        </label>

        <button
          type="submit"
          className={`cf-kumo-btn cf-kumo-btn-primary cf-auth-submit${submitting ? ' is-loading' : ''}`}
          disabled={submitting}
          aria-busy={submitting || undefined}
        >
          <span>{t('auth.loginAction')}</span>
        </button>
      </form>
    </AuthShell>
  );
}
