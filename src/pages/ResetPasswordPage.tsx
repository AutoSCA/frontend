import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AuthApiError,
  VERIFICATION_CODE_TTL_SEC,
  apiResetPassword,
  apiSendVerificationCode,
  apiVerifyEmailCode,
} from '../api/auth';
import { AuthShell } from '../components/AuthShell';
import { EyeIcon, EyeSlashIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LEN = 8;
const OTP_LENGTH = 6;

type ResetStep = 'email' | 'verify' | 'password';
type ResetErrorField = 'email' | 'code' | 'password' | 'passwordConfirm';

function evaluatePasswordRules(pw: string) {
  const minLength = pw.length >= MIN_PASSWORD_LEN;
  const upperLower = /[A-Z]/.test(pw) && /[a-z]/.test(pw);
  const number = /[0-9]/.test(pw);
  const special = /[^A-Za-z0-9\s]/.test(pw);
  return {
    minLength,
    upperLower,
    number,
    special,
    valid: minLength && upperLower && number && special,
  };
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function ResetPasswordPage() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [remainingSec, setRemainingSec] = useState(VERIFICATION_CODE_TTL_SEC);
  const [codeExpiresAt, setCodeExpiresAt] = useState<number | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorField, setErrorField] = useState<ResetErrorField | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const codeRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLInputElement | null>(null);
  const lastErrorsRef = useRef<Record<ResetErrorField, string>>({
    email: '',
    code: '',
    password: '',
    passwordConfirm: '',
  });

  if (errorField && errorMessage) {
    lastErrorsRef.current[errorField] = errorMessage;
  }

  const isVerifyStep = step === 'verify';
  const isCodeExpired = isVerifyStep && remainingSec <= 0;
  const showEmailError = errorField === 'email' && Boolean(errorMessage);
  const showCodeError = errorField === 'code' && Boolean(errorMessage);
  const showPasswordError = errorField === 'password' && Boolean(errorMessage);
  const showConfirmError = errorField === 'passwordConfirm' && Boolean(errorMessage);

  useEffect(() => {
    if (!authLoading && user) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (step !== 'verify' || !codeExpiresAt) return;
    const syncRemaining = () => {
      const next = Math.max(0, Math.ceil((codeExpiresAt - Date.now()) / 1000));
      setRemainingSec(next);
      return next;
    };
    if (syncRemaining() <= 0) return;
    const timer = window.setInterval(() => {
      if (syncRemaining() <= 0) {
        window.clearInterval(timer);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [step, codeExpiresAt]);

  const startCodeCountdown = (seconds: number) => {
    const safeSec = seconds > 0 ? seconds : VERIFICATION_CODE_TTL_SEC;
    setCodeExpiresAt(Date.now() + safeSec * 1000);
    setRemainingSec(safeSec);
  };

  const expireCodeCountdown = () => {
    setCodeExpiresAt(null);
    setRemainingSec(0);
  };

  const clearError = () => {
    if (errorField) setErrorField(null);
    if (errorMessage) setErrorMessage(null);
  };

  const setValidationError = (field: ResetErrorField, message: string) => {
    setErrorField(field);
    setErrorMessage(message);
    requestAnimationFrame(() => {
      if (field === 'email') {
        emailRef.current?.focus({ preventScroll: true });
      } else if (field === 'code') {
        codeRef.current?.focus({ preventScroll: true });
      } else if (field === 'password') {
        passwordRef.current?.focus({ preventScroll: true });
      } else if (field === 'passwordConfirm') {
        confirmRef.current?.focus({ preventScroll: true });
      }
    });
  };

  // Step 1: Send reset verification code
  const handleEmailSubmit = async (e: FormEvent) => {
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

    clearError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiSendVerificationCode({ email: trimmedEmail, purpose: 'reset' });
      setEmail(trimmedEmail);
      setVerificationCode('');
      startCodeCountdown(res.expiresInSec || VERIFICATION_CODE_TTL_SEC);
      setStep('verify');
      showToast(t('auth.toast.codeSent', { email: trimmedEmail }));
      requestAnimationFrame(() => {
        codeRef.current?.focus({ preventScroll: true });
      });
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 400) {
        setValidationError('email', err.message);
      } else {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Step 2: Verify code (or resend when expired)
  const handleVerifyCodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (remainingSec <= 0) {
      clearError();
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const res = await apiSendVerificationCode({ email, purpose: 'reset' });
        setVerificationCode('');
        startCodeCountdown(res.expiresInSec || VERIFICATION_CODE_TTL_SEC);
        showToast(t('auth.toast.codeResent', { email }));
        requestAnimationFrame(() => {
          codeRef.current?.focus({ preventScroll: true });
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    const code = verificationCode.trim();
    if (code.length < OTP_LENGTH) {
      setValidationError('code', t('auth.validation.codeRequired'));
      return;
    }

    clearError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiVerifyEmailCode({ email, code, purpose: 'reset' });
      setCodeExpiresAt(null);
      setVerificationToken(res.verificationToken);
      setPassword('');
      setPasswordConfirm('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      setStep('password');
      showToast(t('auth.toast.emailVerified'));
      requestAnimationFrame(() => {
        passwordRef.current?.focus({ preventScroll: true });
      });
    } catch (err) {
      if (err instanceof AuthApiError && (err.status === 400 || err.status === 429)) {
        if (err.status === 429) {
          expireCodeCountdown();
        }
        setValidationError('code', err.message);
      } else {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Step 3: Set new password & finish reset
  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (!password) {
      setValidationError('password', t('auth.validation.passwordRequired'));
      return;
    }
    if (!evaluatePasswordRules(password).valid) {
      setValidationError('password', t('auth.validation.passwordComplexity'));
      return;
    }
    if (passwordConfirm !== password) {
      setValidationError('passwordConfirm', t('auth.validation.passwordMismatch'));
      return;
    }
    if (!verificationToken) {
      expireCodeCountdown();
      setVerificationCode('');
      setStep('verify');
      showToast(t('auth.toast.authFailed'));
      return;
    }

    clearError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await apiResetPassword({
        email,
        password,
        verificationToken,
      });
      showToast(t('auth.toast.passwordResetSuccess'));
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 400) {
        setValidationError('password', err.message);
      } else if (err instanceof AuthApiError && err.status === 401) {
        setVerificationToken(null);
        setVerificationCode('');
        expireCodeCountdown();
        setStep('verify');
        showToast(err.message);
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
      id="resetPasswordView"
      title={t('auth.resetPassword.title')}
      footer={
        <>
          <span>{t('auth.resetPassword.backToLoginPrompt')}</span>
          <button
            type="button"
            className="cf-auth-switch-link"
            disabled={submitting}
            onClick={() => navigate('/login')}
          >
            {t('auth.switchToLoginLink')}
          </button>
        </>
      }
    >
      {step !== 'password' ? (
        <form
          key="reset-email-verify"
          className="cf-auth-form cf-auth-form--login cf-auth-step-panel"
          onSubmit={isVerifyStep ? handleVerifyCodeSubmit : handleEmailSubmit}
          noValidate
        >
          <div className="cf-auth-step-stack">
            <div className="cf-auth-field">
              <input
                ref={emailRef}
                id="resetEmailInput"
                type="email"
                inputMode="email"
                className={`cf-auth-single-input${isVerifyStep ? ' is-locked' : ''}${
                  errorField === 'email' ? ' is-invalid' : ''
                }`}
                placeholder={t('auth.fields.emailPlaceholder')}
                aria-label={t('auth.fields.email')}
                autoComplete="email"
                spellCheck={false}
                autoFocus={!isVerifyStep}
                value={email}
                disabled={submitting || isVerifyStep}
                aria-invalid={errorField === 'email'}
                aria-describedby={errorField === 'email' ? 'resetEmailError' : undefined}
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
                    id="resetEmailError"
                    role={showEmailError ? 'alert' : undefined}
                  >
                    {lastErrorsRef.current.email}
                  </p>
                </div>
              </div>
            </div>

            <div
              className={`cf-auth-otp-collapse${isVerifyStep ? ' is-open' : ''}`}
              aria-hidden={!isVerifyStep}
            >
              <div className="cf-auth-otp-collapse-inner">
                <div className="cf-auth-otp-slot">
                  <div className="cf-auth-field">
                    <div className="cf-auth-pw-wrap">
                      <input
                        ref={codeRef}
                        id="resetCodeInput"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={OTP_LENGTH}
                        spellCheck={false}
                        className={`cf-auth-single-input cf-auth-single-input--timer${
                          errorField === 'code' ? ' is-invalid' : ''
                        }`}
                        placeholder={t('auth.fields.verificationCodePlaceholder')}
                        aria-label={t('auth.fields.verificationCode')}
                        tabIndex={isVerifyStep ? 0 : -1}
                        readOnly={!isVerifyStep}
                        value={verificationCode}
                        disabled={submitting}
                        aria-invalid={errorField === 'code'}
                        aria-describedby={errorField === 'code' ? 'resetCodeError' : undefined}
                        onChange={(e) => {
                          const next = e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH);
                          setVerificationCode(next);
                          clearError();
                        }}
                      />
                      <span className="cf-auth-input-timer" aria-live="off">
                        {formatCountdown(remainingSec)}
                      </span>
                    </div>
                    <div
                      className={`cf-auth-error-collapse${showCodeError ? ' is-open' : ''}`}
                      aria-hidden={!showCodeError}
                    >
                      <div className="cf-auth-error-collapse-inner">
                        <p
                          className="cf-auth-field-error"
                          id="resetCodeError"
                          role={showCodeError ? 'alert' : undefined}
                        >
                          {lastErrorsRef.current.code}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className={`cf-kumo-btn cf-kumo-btn-primary cf-auth-submit${submitting ? ' is-loading' : ''}`}
            disabled={submitting}
            aria-busy={submitting || undefined}
          >
            <span>
              {isVerifyStep
                ? isCodeExpired
                  ? t('auth.signup.resendCode')
                  : t('auth.signup.verifyCode')
                : t('auth.signup.sendCode')}
            </span>
          </button>
        </form>
      ) : (
        <form
          key="reset-password"
          className="cf-auth-form cf-auth-form--login cf-auth-step-panel"
          onSubmit={handlePasswordSubmit}
          noValidate
        >
          <div className="cf-auth-field">
            <div className="cf-auth-pw-wrap">
              <input
                ref={passwordRef}
                id="resetPasswordInput"
                type={showPassword ? 'text' : 'password'}
                className={`cf-auth-single-input cf-auth-single-input--pw${
                  errorField === 'password' ? ' is-invalid' : ''
                }`}
                placeholder={t('auth.fields.newPasswordPlaceholder')}
                aria-label={t('auth.fields.newPassword')}
                autoComplete="new-password"
                autoFocus
                value={password}
                disabled={submitting}
                aria-invalid={errorField === 'password'}
                aria-describedby={errorField === 'password' ? 'resetPasswordError' : undefined}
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
                  id="resetPasswordError"
                  role={showPasswordError ? 'alert' : undefined}
                >
                  {lastErrorsRef.current.password}
                </p>
              </div>
            </div>
          </div>

          <div className="cf-auth-field">
            <div className="cf-auth-pw-wrap">
              <input
                ref={confirmRef}
                id="resetPasswordConfirmInput"
                type={showConfirmPassword ? 'text' : 'password'}
                className={`cf-auth-single-input cf-auth-single-input--pw${
                  errorField === 'passwordConfirm' ? ' is-invalid' : ''
                }`}
                placeholder={t('auth.fields.newPasswordConfirmPlaceholder')}
                aria-label={t('auth.fields.newPasswordConfirm')}
                autoComplete="new-password"
                value={passwordConfirm}
                disabled={submitting}
                aria-invalid={errorField === 'passwordConfirm'}
                aria-describedby={
                  errorField === 'passwordConfirm' ? 'resetPasswordConfirmError' : undefined
                }
                onChange={(e) => {
                  setPasswordConfirm(e.target.value);
                  clearError();
                }}
              />
              <button
                type="button"
                className="cf-auth-pw-toggle"
                tabIndex={-1}
                title={showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                aria-label={showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                onClick={() => setShowConfirmPassword((prev) => !prev)}
              >
                {showConfirmPassword ? <EyeSlashIcon /> : <EyeIcon />}
              </button>
            </div>
            <div
              className={`cf-auth-error-collapse${showConfirmError ? ' is-open' : ''}`}
              aria-hidden={!showConfirmError}
            >
              <div className="cf-auth-error-collapse-inner">
                <p
                  className="cf-auth-field-error"
                  id="resetPasswordConfirmError"
                  role={showConfirmError ? 'alert' : undefined}
                >
                  {lastErrorsRef.current.passwordConfirm}
                </p>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className={`cf-kumo-btn cf-kumo-btn-primary cf-auth-submit${submitting ? ' is-loading' : ''}`}
            disabled={submitting}
            aria-busy={submitting || undefined}
          >
            <span>{t('auth.resetPassword.submit')}</span>
          </button>
        </form>
      )}
    </AuthShell>
  );
}
