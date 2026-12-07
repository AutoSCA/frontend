import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AuthApiError, apiChangePassword } from '../api/auth';
import { EditIcon, EyeIcon, EyeSlashIcon, TrashIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';

const MIN_PASSWORD_LEN = 8;
const MODAL_FADE_MS = 220;

type ActiveModal = 'password' | 'delete' | null;
type PasswordErrorField = 'current' | 'next' | 'confirm';

function isValidPassword(pw: string): boolean {
  if (pw.length < MIN_PASSWORD_LEN) return false;
  return (
    /[A-Z]/.test(pw) &&
    /[a-z]/.test(pw) &&
    /[0-9]/.test(pw) &&
    /[^A-Za-z0-9\s]/.test(pw)
  );
}

export function SettingsPage() {
  const { user, loading: authLoading, deleteAccount, clearAuthState } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  // Centered action modal state (Cloudflare style)
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [mountedModal, setMountedModal] = useState<ActiveModal>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Password change modal fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwErrorField, setPwErrorField] = useState<PasswordErrorField | null>(null);
  const [pwErrorMessage, setPwErrorMessage] = useState<string | null>(null);

  // Delete account modal fields
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const redirectingToLoginRef = useRef(false);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const currentPwRef = useRef<HTMLInputElement | null>(null);
  const newPwRef = useRef<HTMLInputElement | null>(null);
  const confirmPwRef = useRef<HTMLInputElement | null>(null);
  const deletePwRef = useRef<HTMLInputElement | null>(null);

  const lastPwErrorsRef = useRef<Record<PasswordErrorField, string>>({
    current: '',
    next: '',
    confirm: '',
  });
  const lastDeleteErrorRef = useRef('');

  if (pwErrorField && pwErrorMessage) {
    lastPwErrorsRef.current[pwErrorField] = pwErrorMessage;
  }
  if (deleteError) {
    lastDeleteErrorRef.current = deleteError;
  }

  useEffect(() => {
    if (!authLoading && !user && !redirectingToLoginRef.current) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (activeModal) {
      setMountedModal(activeModal);
      return;
    }
    setModalVisible(false);
    const timer = window.setTimeout(() => {
      setMountedModal(null);
    }, MODAL_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [activeModal]);

  useEffect(() => {
    if (!mountedModal || !activeModal) return;
    const backdrop = backdropRef.current;
    if (backdrop) void backdrop.getBoundingClientRect();
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setModalVisible(true);
        if (activeModal === 'password') {
          currentPwRef.current?.focus({ preventScroll: true });
        } else if (activeModal === 'delete') {
          deletePwRef.current?.focus({ preventScroll: true });
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [mountedModal, activeModal]);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) setActiveModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal]);

  if (!user) return null;

  const showCurrentError = pwErrorField === 'current' && Boolean(pwErrorMessage);
  const showNextError = pwErrorField === 'next' && Boolean(pwErrorMessage);
  const showConfirmError = pwErrorField === 'confirm' && Boolean(pwErrorMessage);
  const showDeleteError = Boolean(deleteError);

  const clearPwError = () => {
    if (pwErrorField) setPwErrorField(null);
    if (pwErrorMessage) setPwErrorMessage(null);
  };

  const setPwValidationError = (field: PasswordErrorField, message: string) => {
    setPwErrorField(field);
    setPwErrorMessage(message);
    requestAnimationFrame(() => {
      if (field === 'current') currentPwRef.current?.focus({ preventScroll: true });
      else if (field === 'next') newPwRef.current?.focus({ preventScroll: true });
      else if (field === 'confirm') confirmPwRef.current?.focus({ preventScroll: true });
    });
  };

  const openPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPw(false);
    setShowNewPw(false);
    setShowConfirmPw(false);
    setPwErrorField(null);
    setPwErrorMessage(null);
    setActiveModal('password');
  };

  const openDeleteModal = () => {
    setDeletePassword('');
    setShowDeletePw(false);
    setDeleteError(null);
    setActiveModal('delete');
  };

  const closeModal = () => {
    if (submittingRef.current) return;
    setActiveModal(null);
  };

  const handleSessionExpired = (message?: string) => {
    redirectingToLoginRef.current = true;
    setActiveModal(null);
    clearAuthState();
    showToast(message || t('auth.toast.sessionExpired'));
    navigate('/login', { replace: true });
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (!currentPassword) {
      setPwValidationError('current', t('settings.password.currentRequired'));
      return;
    }
    if (!newPassword) {
      setPwValidationError('next', t('auth.validation.passwordRequired'));
      return;
    }
    if (!isValidPassword(newPassword)) {
      setPwValidationError('next', t('auth.validation.passwordComplexity'));
      return;
    }
    if (newPassword === currentPassword) {
      setPwValidationError('next', t('settings.password.sameAsCurrent'));
      return;
    }
    if (confirmPassword !== newPassword) {
      setPwValidationError('confirm', t('auth.validation.passwordMismatch'));
      return;
    }

    clearPwError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await apiChangePassword({
        currentPassword,
        newPassword,
      });
      setActiveModal(null);
      showToast(t('settings.password.success'));
    } catch (err) {
      if (err instanceof AuthApiError) {
        if (err.status === 401 || err.code === 'UNAUTHORIZED') {
          handleSessionExpired(err.message);
        } else if (
          err.status === 403 ||
          err.code === 'INVALID_PASSWORD' ||
          err.code === 'CURRENT_PASSWORD_REQUIRED'
        ) {
          setPwValidationError('current', err.message);
        } else if (
          err.status === 400 ||
          err.code === 'WEAK_PASSWORD' ||
          err.code === 'SAME_PASSWORD'
        ) {
          setPwValidationError('next', err.message);
        } else {
          showToast(err.message);
        }
      } else {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDeleteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (!deletePassword) {
      setDeleteError(t('auth.validation.passwordRequired'));
      requestAnimationFrame(() => {
        deletePwRef.current?.focus({ preventScroll: true });
      });
      return;
    }

    setDeleteError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await deleteAccount({ password: deletePassword });
      setActiveModal(null);
      showToast(t('settings.deleteAccount.success'));
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof AuthApiError) {
        if (err.status === 401 || err.code === 'UNAUTHORIZED') {
          handleSessionExpired(err.message);
        } else if (
          err.status === 403 ||
          err.status === 400 ||
          err.code === 'INVALID_PASSWORD' ||
          err.code === 'PASSWORD_REQUIRED'
        ) {
          setDeleteError(err.message);
          requestAnimationFrame(() => {
            deletePwRef.current?.focus({ preventScroll: true });
          });
        } else {
          showToast(err.message);
        }
      } else {
        showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="cf-list-stack cf-view" id="settingsView">
      <section className="cf-sandbox-panel" id="settings-section">
        <div className="cf-sandbox-header">
          <div className="cf-sandbox-title-wrap">
            <h2 className="cf-sandbox-heading">{t('settings.title')}</h2>
          </div>
        </div>

        <div className="cf-settings-list" id="settingsListContainer">
          <div className="cf-settings-card">
            <div className="cf-settings-card-row">
              <div className="cf-settings-card-title">{t('settings.account.label')}</div>
              <span className="cf-settings-email-value" title={user.email}>
                {user.email}
              </span>
            </div>

            <div className="cf-settings-card-row">
              <div className="cf-settings-card-title">{t('settings.password.label')}</div>
              <button
                type="button"
                className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon"
                id="openChangePasswordModalBtn"
                title={t('settings.password.modalTitle')}
                aria-label={t('settings.password.modalTitle')}
                onClick={openPasswordModal}
              >
                <EditIcon />
              </button>
            </div>
          </div>

          <div className="cf-settings-card">
            <div className="cf-settings-card-row">
              <div className="cf-settings-card-title">{t('settings.deleteAccount.label')}</div>
              <button
                type="button"
                className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete"
                id="openDeleteAccountModalBtn"
                title={t('settings.deleteAccount.modalTitle')}
                aria-label={t('settings.deleteAccount.modalTitle')}
                onClick={openDeleteModal}
              >
                <TrashIcon />
              </button>
            </div>
          </div>
        </div>
      </section>

      {mountedModal &&
        createPortal(
          <div
            ref={backdropRef}
            className={`cf-confirm-backdrop${modalVisible ? ' is-open' : ''}`}
            id={mountedModal === 'password' ? 'changePasswordModal' : 'deleteAccountModal'}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            {mountedModal === 'password' ? (
              <form
                className="cf-confirm-card cf-settings-modal-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="changePasswordModalTitle"
                aria-describedby="changePasswordModalDesc"
                onSubmit={(e) => void handlePasswordSubmit(e)}
                noValidate
              >
                <div className="cf-confirm-header">
                  <h3 className="cf-confirm-title" id="changePasswordModalTitle">
                    {t('settings.password.modalTitle')}
                  </h3>
                </div>

                <div className="cf-confirm-body">
                  <p className="cf-confirm-desc" id="changePasswordModalDesc">
                    {t('settings.password.modalDesc', { email: user.email })}
                  </p>

                  <div className="cf-settings-modal-fields">
                    <div className="cf-auth-field">
                      <div className="cf-auth-pw-wrap">
                        <input
                          ref={currentPwRef}
                          id="settingsCurrentPassword"
                          type={showCurrentPw ? 'text' : 'password'}
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${
                            pwErrorField === 'current' ? ' is-invalid' : ''
                          }`}
                          placeholder={t('settings.password.currentLabel')}
                          aria-label={t('settings.password.currentLabel')}
                          autoComplete="current-password"
                          value={currentPassword}
                          disabled={submitting}
                          aria-invalid={pwErrorField === 'current'}
                          aria-describedby={pwErrorField === 'current' ? 'settingsCurrentPwError' : undefined}
                          onChange={(e) => {
                            setCurrentPassword(e.target.value);
                            clearPwError();
                          }}
                        />
                        <button
                          type="button"
                          className="cf-auth-pw-toggle"
                          tabIndex={-1}
                          disabled={submitting}
                          title={showCurrentPw ? t('auth.hidePassword') : t('auth.showPassword')}
                          aria-label={showCurrentPw ? t('auth.hidePassword') : t('auth.showPassword')}
                          onClick={() => setShowCurrentPw((prev) => !prev)}
                        >
                          {showCurrentPw ? <EyeSlashIcon /> : <EyeIcon />}
                        </button>
                      </div>
                      <div
                        className={`cf-auth-error-collapse${showCurrentError ? ' is-open' : ''}`}
                        aria-hidden={!showCurrentError}
                      >
                        <div className="cf-auth-error-collapse-inner">
                          <p
                            className="cf-auth-field-error"
                            id="settingsCurrentPwError"
                            role={showCurrentError ? 'alert' : undefined}
                          >
                            {lastPwErrorsRef.current.current}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="cf-auth-field">
                      <div className="cf-auth-pw-wrap">
                        <input
                          ref={newPwRef}
                          id="settingsNewPassword"
                          type={showNewPw ? 'text' : 'password'}
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${
                            pwErrorField === 'next' ? ' is-invalid' : ''
                          }`}
                          placeholder={t('settings.password.newLabel')}
                          aria-label={t('settings.password.newLabel')}
                          autoComplete="new-password"
                          value={newPassword}
                          disabled={submitting}
                          aria-invalid={pwErrorField === 'next'}
                          aria-describedby={pwErrorField === 'next' ? 'settingsNewPwError' : undefined}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            clearPwError();
                          }}
                        />
                        <button
                          type="button"
                          className="cf-auth-pw-toggle"
                          tabIndex={-1}
                          disabled={submitting}
                          title={showNewPw ? t('auth.hidePassword') : t('auth.showPassword')}
                          aria-label={showNewPw ? t('auth.hidePassword') : t('auth.showPassword')}
                          onClick={() => setShowNewPw((prev) => !prev)}
                        >
                          {showNewPw ? <EyeSlashIcon /> : <EyeIcon />}
                        </button>
                      </div>
                      <div
                        className={`cf-auth-error-collapse${showNextError ? ' is-open' : ''}`}
                        aria-hidden={!showNextError}
                      >
                        <div className="cf-auth-error-collapse-inner">
                          <p
                            className="cf-auth-field-error"
                            id="settingsNewPwError"
                            role={showNextError ? 'alert' : undefined}
                          >
                            {lastPwErrorsRef.current.next}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="cf-auth-field">
                      <div className="cf-auth-pw-wrap">
                        <input
                          ref={confirmPwRef}
                          id="settingsConfirmPassword"
                          type={showConfirmPw ? 'text' : 'password'}
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${
                            pwErrorField === 'confirm' ? ' is-invalid' : ''
                          }`}
                          placeholder={t('settings.password.confirmLabel')}
                          aria-label={t('settings.password.confirmLabel')}
                          autoComplete="new-password"
                          value={confirmPassword}
                          disabled={submitting}
                          aria-invalid={pwErrorField === 'confirm'}
                          aria-describedby={pwErrorField === 'confirm' ? 'settingsConfirmPwError' : undefined}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            clearPwError();
                          }}
                        />
                        <button
                          type="button"
                          className="cf-auth-pw-toggle"
                          tabIndex={-1}
                          disabled={submitting}
                          title={showConfirmPw ? t('auth.hidePassword') : t('auth.showPassword')}
                          aria-label={showConfirmPw ? t('auth.hidePassword') : t('auth.showPassword')}
                          onClick={() => setShowConfirmPw((prev) => !prev)}
                        >
                          {showConfirmPw ? <EyeSlashIcon /> : <EyeIcon />}
                        </button>
                      </div>
                      <div
                        className={`cf-auth-error-collapse${showConfirmError ? ' is-open' : ''}`}
                        aria-hidden={!showConfirmError}
                      >
                        <div className="cf-auth-error-collapse-inner">
                          <p
                            className="cf-auth-field-error"
                            id="settingsConfirmPwError"
                            role={showConfirmError ? 'alert' : undefined}
                          >
                            {lastPwErrorsRef.current.confirm}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="cf-confirm-footer">
                  <button
                    type="button"
                    className="cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-soft"
                    disabled={submitting}
                    onClick={closeModal}
                  >
                    <span>{t('common.cancel')}</span>
                  </button>
                  <button
                    type="submit"
                    className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-primary-ghost${
                      submitting ? ' is-loading' : ''
                    }`}
                    id="confirmChangePasswordBtn"
                    disabled={submitting}
                    aria-busy={submitting || undefined}
                  >
                    <span>{t('settings.password.action')}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form
                className="cf-confirm-card cf-settings-modal-card"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="deleteAccountModalTitle"
                aria-describedby="deleteAccountModalDesc"
                onSubmit={(e) => void handleDeleteSubmit(e)}
                noValidate
              >
                <div className="cf-confirm-header">
                  <h3 className="cf-confirm-title" id="deleteAccountModalTitle">
                    {t('settings.deleteAccount.modalTitle')}
                  </h3>
                </div>

                <div className="cf-confirm-body">
                  <p className="cf-confirm-desc" id="deleteAccountModalDesc">
                    {t('settings.deleteAccount.modalDesc')}
                  </p>

                  <div className="cf-settings-modal-fields">
                    <div className="cf-auth-field">
                      <div className="cf-auth-pw-wrap">
                        <input
                          ref={deletePwRef}
                          id="deleteAccountPasswordInput"
                          type={showDeletePw ? 'text' : 'password'}
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${
                            showDeleteError ? ' is-invalid' : ''
                          }`}
                          placeholder={t('auth.fields.passwordPlaceholder')}
                          aria-label={t('auth.fields.password')}
                          autoComplete="current-password"
                          value={deletePassword}
                          disabled={submitting}
                          aria-invalid={showDeleteError}
                          aria-describedby={showDeleteError ? 'deleteAccountPasswordError' : undefined}
                          onChange={(e) => {
                            setDeletePassword(e.target.value);
                            if (deleteError) setDeleteError(null);
                          }}
                        />
                        <button
                          type="button"
                          className="cf-auth-pw-toggle"
                          tabIndex={-1}
                          disabled={submitting}
                          title={showDeletePw ? t('auth.hidePassword') : t('auth.showPassword')}
                          aria-label={showDeletePw ? t('auth.hidePassword') : t('auth.showPassword')}
                          onClick={() => setShowDeletePw((prev) => !prev)}
                        >
                          {showDeletePw ? <EyeSlashIcon /> : <EyeIcon />}
                        </button>
                      </div>
                      <div
                        className={`cf-auth-error-collapse${showDeleteError ? ' is-open' : ''}`}
                        aria-hidden={!showDeleteError}
                      >
                        <div className="cf-auth-error-collapse-inner">
                          <p
                            className="cf-auth-field-error"
                            id="deleteAccountPasswordError"
                            role={showDeleteError ? 'alert' : undefined}
                          >
                            {lastDeleteErrorRef.current}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="cf-confirm-footer">
                  <button
                    type="button"
                    className="cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-soft"
                    disabled={submitting}
                    onClick={closeModal}
                  >
                    <span>{t('common.cancel')}</span>
                  </button>
                  <button
                    type="submit"
                    className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-danger-ghost${
                      submitting ? ' is-loading' : ''
                    }`}
                    id="confirmDeleteAccountBtn"
                    disabled={submitting}
                    aria-busy={submitting || undefined}
                  >
                    <span>{t('settings.deleteAccount.confirmAction')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
