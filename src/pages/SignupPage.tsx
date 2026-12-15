import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AuthApiError,
  VERIFICATION_CODE_TTL_SEC,
  apiSendVerificationCode,
  apiVerifyEmailCode,
} from '../api/auth';
import { AuthShell } from '../components/AuthShell';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EyeIcon, EyeSlashIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_SIGNUP_PASSWORD_LEN = 8;
const OTP_LENGTH = 6;

type SignupStep = 'email' | 'verify' | 'password';
type SignupErrorField = 'email' | 'code' | 'password' | 'passwordConfirm';

function evaluatePasswordRules(pw: string) {
  const minLength = pw.length >= MIN_SIGNUP_PASSWORD_LEN;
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

export function SignupPage() {
  const { user, loading: authLoading, signUp } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [signupStep, setSignupStep] = useState<SignupStep>('email');
  const [signupEmail, setSignupEmail] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [remainingSec, setRemainingSec] = useState(VERIFICATION_CODE_TTL_SEC);
  const [codeExpiresAt, setCodeExpiresAt] = useState<number | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorField, setErrorField] = useState<SignupErrorField | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completedEmail, setCompletedEmail] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const signupEmailRef = useRef<HTMLInputElement | null>(null);
  const codeRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLInputElement | null>(null);
  const lastErrorsRef = useRef<Record<SignupErrorField, string>>({
    email: '',
    code: '',
    password: '',
    passwordConfirm: '',
  });

  if (errorField && errorMessage) {
    lastErrorsRef.current[errorField] = errorMessage;
  }

  const isVerifyStep = signupStep === 'verify';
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

  // Countdown timer during email verification step (wall-clock accurate across tab switches)
  useEffect(() => {
    if (signupStep !== 'verify' || !codeExpiresAt) return;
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
  }, [signupStep, codeExpiresAt]);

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

  const setValidationError = (field: SignupErrorField, message: string) => {
    setErrorField(field);
    setErrorMessage(message);
    requestAnimationFrame(() => {
      if (field === 'email') {
        signupEmailRef.current?.focus({ preventScroll: true });
      } else if (field === 'code') {
        codeRef.current?.focus({ preventScroll: true });
      } else if (field === 'password') {
        passwordRef.current?.focus({ preventScroll: true });
      } else if (field === 'passwordConfirm') {
        confirmRef.current?.focus({ preventScroll: true });
      }
    });
  };

  // Step 1: Send verification email
  const handleSignupEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const trimmedEmail = signupEmail.trim();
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
      const res = await apiSendVerificationCode({ email: trimmedEmail });
      setSignupEmail(trimmedEmail);
      setVerificationCode('');
      startCodeCountdown(res.expiresInSec || VERIFICATION_CODE_TTL_SEC);
      setSignupStep('verify');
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

  // Step 2: Verify code (or resend automatically when timer reaches 0:00)
  const handleVerifyCodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (remainingSec <= 0) {
      clearError();
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const res = await apiSendVerificationCode({ email: signupEmail });
        setVerificationCode('');
        startCodeCountdown(res.expiresInSec || VERIFICATION_CODE_TTL_SEC);
        showToast(t('auth.toast.codeResent', { email: signupEmail }));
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
      const res = await apiVerifyEmailCode({ email: signupEmail, code });
      setCodeExpiresAt(null);
      setVerificationToken(res.verificationToken);
      setPassword('');
      setPasswordConfirm('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      setSignupStep('password');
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

  // Step 3: Set password & finish signup
  const handleSignupPasswordSubmit = async (e: FormEvent) => {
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
      setSignupStep('verify');
      showToast(t('auth.toast.authFailed'));
      return;
    }

    clearError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const createdUser = await signUp({
        email: signupEmail,
        password,
        verificationToken,
      });
      setCompletedEmail(createdUser.email || signupEmail);
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 400) {
        setValidationError('password', err.message);
      } else if (err instanceof AuthApiError && err.status === 401) {
        setVerificationToken(null);
        setVerificationCode('');
        expireCodeCountdown();
        setSignupStep('verify');
        showToast(err.message);
      } else {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSuccessModalConfirm = () => {
    setCompletedEmail(null);
    navigate('/login', { replace: true });
  };

  return (
    <>
    <AuthShell
      id="signupView"
      title={t('auth.signup.title')}
      footer={
        <>
          <span>{t('auth.switchToLoginPrompt')}</span>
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
      {signupStep !== 'password' ? (
        <form
          key="signup-email-verify"
          className="cf-auth-form cf-auth-form--login cf-auth-step-panel"
          onSubmit={isVerifyStep ? handleVerifyCodeSubmit : handleSignupEmailSubmit}
          noValidate
        >
          <div className="cf-auth-step-stack">
            <div className="cf-auth-field">
              <input
                ref={signupEmailRef}
                id="signupEmailInput"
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
                value={signupEmail}
                disabled={submitting || isVerifyStep}
                aria-invalid={errorField === 'email'}
                aria-describedby={errorField === 'email' ? 'signupEmailError' : undefined}
                onChange={(e) => {
                  setSignupEmail(e.target.value);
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
                    id="signupEmailError"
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
                        id="signupCodeInput"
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
                        aria-describedby={errorField === 'code' ? 'signupCodeError' : undefined}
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
                          id="signupCodeError"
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
          key="signup-password"
          className="cf-auth-form cf-auth-form--login cf-auth-step-panel"
          onSubmit={handleSignupPasswordSubmit}
          noValidate
        >
          <div className="cf-auth-field">
            <div className="cf-auth-pw-wrap">
              <input
                ref={passwordRef}
                id="signupPasswordInput"
                type={showPassword ? 'text' : 'password'}
                className={`cf-auth-single-input cf-auth-single-input--pw${
                  errorField === 'password' ? ' is-invalid' : ''
                }`}
                placeholder={t('auth.fields.passwordPlaceholder')}
                aria-label={t('auth.fields.password')}
                autoComplete="new-password"
                autoFocus
                value={password}
                disabled={submitting}
                aria-invalid={errorField === 'password'}
                aria-describedby={errorField === 'password' ? 'signupPasswordError' : undefined}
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
                  id="signupPasswordError"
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
                id="signupPasswordConfirmInput"
                type={showConfirmPassword ? 'text' : 'password'}
                className={`cf-auth-single-input cf-auth-single-input--pw${
                  errorField === 'passwordConfirm' ? ' is-invalid' : ''
                }`}
                placeholder={t('auth.fields.passwordConfirmPlaceholder')}
                aria-label={t('auth.fields.passwordConfirm')}
                autoComplete="new-password"
                value={passwordConfirm}
                disabled={submitting}
                aria-invalid={errorField === 'passwordConfirm'}
                aria-describedby={
                  errorField === 'passwordConfirm' ? 'signupPasswordConfirmError' : undefined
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
                  id="signupPasswordConfirmError"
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
            disabled={submitting || Boolean(completedEmail)}
            aria-busy={submitting || undefined}
          >
            <span>{t('auth.signup.completeSignup')}</span>
          </button>
        </form>
      )}
    </AuthShell>
    <ConfirmDialog
      open={Boolean(completedEmail)}
      title={t('auth.signup.successModalTitle')}
      description={t('auth.signup.successModalDesc', { email: completedEmail || signupEmail })}
      confirmLabel={t('auth.signup.successModalConfirm')}
      confirmVariant="soft"
      onConfirm={handleSuccessModalConfirm}
      onCancel={handleSuccessModalConfirm}
    />
    </>
  );
}
