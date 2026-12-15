import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AuthApiError, apiChangePassword } from '../api/auth';
import { ApiError, apiDeleteAgentConfig, apiGetAgentConfig, apiPutAgentConfig } from '../api/autosca';
import { CaretDownIcon, EditIcon, EyeIcon, EyeSlashIcon, TrashIcon } from '../components/Icons';
import { appConfig } from '../config';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import type { AgentConfig, AgentProvider } from '../types';

const MIN_PASSWORD_LEN = 8;
const MODAL_FADE_MS = 220;

type ActiveModal = 'password' | 'delete' | 'agentConfig' | 'deleteAgentConfig' | null;
type PasswordErrorField = 'current' | 'next' | 'confirm';
type AgentErrorField = 'model' | 'apiKey';

const PROVIDER_META = appConfig.ai.providers;

const PROVIDERS: AgentProvider[] = ['gemini', 'openai', 'anthropic'];

const EMPTY_AGENT_CONFIG: AgentConfig = {
  configured: false,
  provider: null,
  model: null,
  api_key_hint: null,
  updated_at: null,
};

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
  const { counts: scannerCounts, agentCounts } = useAppData();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  // Centered action modal state (Cloudflare style)
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [mountedModal, setMountedModal] = useState<ActiveModal>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // AI Agent Config (BYOK) state
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(EMPTY_AGENT_CONFIG);
  const [agentConfigLoading, setAgentConfigLoading] = useState(true);
  const [aiProvider, setAiProvider] = useState<AgentProvider>('gemini');
  const [aiModel, setAiModel] = useState('');
  const [aiApiKey, setAiApiKey] = useState('');
  const [showAiApiKey, setShowAiApiKey] = useState(false);
  const [aiErrorField, setAiErrorField] = useState<AgentErrorField | null>(null);
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null);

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
  const aiModelRef = useRef<HTMLInputElement | null>(null);
  const aiApiKeyRef = useRef<HTMLInputElement | null>(null);

  const lastPwErrorsRef = useRef<Record<PasswordErrorField, string>>({
    current: '',
    next: '',
    confirm: '',
  });
  const lastAiErrorsRef = useRef<Record<AgentErrorField, string>>({
    model: '',
    apiKey: '',
  });
  const lastDeleteErrorRef = useRef('');

  if (pwErrorField && pwErrorMessage) {
    lastPwErrorsRef.current[pwErrorField] = pwErrorMessage;
  }
  if (aiErrorField && aiErrorMessage) {
    lastAiErrorsRef.current[aiErrorField] = aiErrorMessage;
  }
  if (deleteError) {
    lastDeleteErrorRef.current = deleteError;
  }

  useEffect(() => {
    if (!authLoading && !user && !redirectingToLoginRef.current) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  const fetchAgentConfig = useCallback(async () => {
    if (!user) return;
    setAgentConfigLoading(true);
    try {
      const cfg = await apiGetAgentConfig();
      setAgentConfig(cfg);
    } catch {
      setAgentConfig(EMPTY_AGENT_CONFIG);
    } finally {
      setAgentConfigLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void fetchAgentConfig();
    }
  }, [user, fetchAgentConfig]);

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
        } else if (activeModal === 'agentConfig') {
          aiModelRef.current?.focus({ preventScroll: true });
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
  const showAiModelError = aiErrorField === 'model' && Boolean(aiErrorMessage);
  const showAiApiKeyError = aiErrorField === 'apiKey' && Boolean(aiErrorMessage);

  const isSameProviderAsSaved = Boolean(
    agentConfig.configured && agentConfig.provider === aiProvider
  );

  const clearPwError = () => {
    if (pwErrorField) setPwErrorField(null);
    if (pwErrorMessage) setPwErrorMessage(null);
  };

  const clearAiError = () => {
    if (aiErrorField) setAiErrorField(null);
    if (aiErrorMessage) setAiErrorMessage(null);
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

  const setAiValidationError = (field: AgentErrorField, message: string) => {
    setAiErrorField(field);
    setAiErrorMessage(message);
    requestAnimationFrame(() => {
      if (field === 'model') aiModelRef.current?.focus({ preventScroll: true });
      else aiApiKeyRef.current?.focus({ preventScroll: true });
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

  const getActiveJobsBlockMessage = () => {
    const hasScannerRunning = scannerCounts.running > 0;
    const hasAgentRunning = agentCounts.running > 0;
    if (hasScannerRunning && hasAgentRunning) {
      return t('settings.deleteAccount.blockedByBoth');
    }
    if (hasScannerRunning) {
      return t('settings.deleteAccount.blockedByScanner');
    }
    if (hasAgentRunning) {
      return t('settings.deleteAccount.blockedByAgent');
    }
    return null;
  };

  const openDeleteModal = () => {
    const blockedMsg = getActiveJobsBlockMessage();
    if (blockedMsg) {
      showToast(blockedMsg);
      return;
    }
    setDeletePassword('');
    setShowDeletePw(false);
    setDeleteError(null);
    setActiveModal('delete');
  };

  const openAgentConfigModal = () => {
    const initialProvider: AgentProvider =
      agentConfig.configured && agentConfig.provider ? agentConfig.provider : 'gemini';
    setAiProvider(initialProvider);
    setAiModel(agentConfig.configured && agentConfig.model ? agentConfig.model : '');
    setAiApiKey('');
    setShowAiApiKey(false);
    setAiErrorField(null);
    setAiErrorMessage(null);
    setActiveModal('agentConfig');
  };

  const openDeleteAgentConfigModal = () => {
    setActiveModal('deleteAgentConfig');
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

  const handleSelectProvider = (nextProvider: AgentProvider) => {
    if (nextProvider === aiProvider || submitting) return;
    setAiProvider(nextProvider);
    if (agentConfig.configured && agentConfig.provider === nextProvider && agentConfig.model) {
      setAiModel(agentConfig.model);
    } else {
      setAiModel('');
    }
    clearAiError();
  };

  const handleAgentConfigSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const trimmedModel = aiModel.trim();
    const trimmedKey = aiApiKey.trim();

    if (!trimmedModel) {
      setAiValidationError('model', t('settings.agentConfig.modelRequired'));
      return;
    }
    if (!trimmedKey && !isSameProviderAsSaved) {
      setAiValidationError('apiKey', t('settings.agentConfig.apiKeyRequired'));
      return;
    }

    clearAiError();
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const saved = await apiPutAgentConfig({
        provider: aiProvider,
        model: trimmedModel,
        ...(trimmedKey ? { api_key: trimmedKey } : {}),
      });
      setAgentConfig(saved);
      setActiveModal(null);
      showToast(t('settings.agentConfig.saveSuccess'));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          handleSessionExpired(err.message);
        } else if (err.code === 'INVALID_MODEL' || err.code === 'MODEL_NOT_FOUND') {
          setAiValidationError('model', err.message);
        } else if (
          err.code === 'INVALID_API_KEY' ||
          err.code === 'API_KEY_REQUIRED' ||
          err.code === 'PROVIDER_UNAVAILABLE'
        ) {
          setAiValidationError('apiKey', err.message);
        } else {
          showToast(err.message);
        }
      } else {
        showToast(err instanceof Error ? err.message : t('toast.requestError'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDeleteAgentConfig = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await apiDeleteAgentConfig();
      setAgentConfig(EMPTY_AGENT_CONFIG);
      setActiveModal(null);
      showToast(t('settings.agentConfig.deleteSuccess'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired(err.message);
      } else {
        showToast(err instanceof Error ? err.message : t('toast.requestError'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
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
        } else if (err.status === 409 || err.code === 'ACTIVE_JOBS_EXIST') {
          setActiveModal(null);
          showToast(err.message);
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

  const savedProviderLabel = agentConfig.provider ? PROVIDER_META[agentConfig.provider]?.label : '';

  const modalId =
    mountedModal === 'password'
      ? 'changePasswordModal'
      : mountedModal === 'delete'
        ? 'deleteAccountModal'
        : mountedModal === 'agentConfig'
          ? 'agentConfigModal'
          : 'deleteAgentConfigModal';

  return (
    <div className="cf-list-stack cf-view" id="settingsView">
      <section className="cf-scanner-panel" id="settings-section">
        <div className="cf-scanner-header">
          <div className="cf-scanner-title-wrap">
            <h2 className="cf-scanner-heading">{t('settings.title')}</h2>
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
              <div className="cf-settings-card-title">{t('settings.agentConfig.label')}</div>

              <div className="cf-settings-ai-right">
                {agentConfigLoading ? (
                  <span className="cf-skel cf-skel-text" style={{ width: 150, height: 14 }} aria-hidden="true" />
                ) : agentConfig.configured ? (
                  <span
                    className="cf-settings-email-value"
                    title={`${savedProviderLabel} · ${agentConfig.model}`}
                  >
                    {savedProviderLabel} · {agentConfig.model}
                  </span>
                ) : (
                  <span className="cf-settings-email-value">{t('settings.agentConfig.unconfigured')}</span>
                )}

                <div className="cf-row-actions">
                  <button
                    type="button"
                    className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon"
                    id="openAgentConfigModalBtn"
                    disabled={agentConfigLoading}
                    title={t(agentConfig.configured ? 'settings.agentConfig.modalEditTitle' : 'settings.agentConfig.modalTitle')}
                    aria-label={t(agentConfig.configured ? 'settings.agentConfig.modalEditTitle' : 'settings.agentConfig.modalTitle')}
                    onClick={openAgentConfigModal}
                  >
                    <EditIcon />
                  </button>
                  {agentConfig.configured && (
                    <button
                      type="button"
                      className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete"
                      id="openDeleteAgentConfigModalBtn"
                      disabled={agentConfigLoading}
                      title={t('settings.agentConfig.deleteModalTitle')}
                      aria-label={t('settings.agentConfig.deleteModalTitle')}
                      onClick={openDeleteAgentConfigModal}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </div>
              </div>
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
            id={modalId}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            {mountedModal === 'agentConfig' ? (
              <form
                className="cf-confirm-card cf-settings-modal-card cf-settings-ai-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="agentConfigModalTitle"
                aria-describedby="agentConfigModalDesc"
                onSubmit={(e) => void handleAgentConfigSubmit(e)}
                noValidate
              >
                <div className="cf-confirm-header">
                  <h3 className="cf-confirm-title" id="agentConfigModalTitle">
                    {t(agentConfig.configured ? 'settings.agentConfig.modalEditTitle' : 'settings.agentConfig.modalTitle')}
                  </h3>
                </div>

                <div className="cf-confirm-body">
                  <p className="cf-confirm-desc" id="agentConfigModalDesc">
                    {t(agentConfig.configured ? 'settings.agentConfig.modalEditDesc' : 'settings.agentConfig.modalDesc')}
                  </p>

                  <div className="cf-settings-modal-fields">
                    <div className="cf-auth-field">
                      <div className="cf-settings-select-wrap">
                        <select
                          id="settingsAiProviderSelect"
                          className="cf-auth-single-input cf-settings-modal-input cf-settings-select"
                          aria-label={t('settings.agentConfig.providerLabel')}
                          value={aiProvider}
                          disabled={submitting}
                          onChange={(e) => handleSelectProvider(e.target.value as AgentProvider)}
                        >
                          {PROVIDERS.map((p) => (
                            <option key={p} value={p}>
                              {PROVIDER_META[p].label}
                            </option>
                          ))}
                        </select>
                        <span className="cf-settings-select-caret" aria-hidden="true">
                          <CaretDownIcon />
                        </span>
                      </div>
                    </div>

                    <div className="cf-auth-field">
                      <input
                        ref={aiModelRef}
                        id="settingsAiModelInput"
                        type="text"
                        className={`cf-auth-single-input cf-settings-modal-input${showAiModelError ? ' is-invalid' : ''
                          }`}
                        placeholder={t('settings.agentConfig.modelPlaceholder')}
                        aria-label={t('settings.agentConfig.modelLabel')}
                        autoComplete="off"
                        value={aiModel}
                        disabled={submitting}
                        aria-invalid={showAiModelError}
                        aria-describedby={showAiModelError ? 'settingsAiModelError' : undefined}
                        onChange={(e) => {
                          setAiModel(e.target.value);
                          clearAiError();
                        }}
                      />
                      <div
                        className={`cf-auth-error-collapse${showAiModelError ? ' is-open' : ''}`}
                        aria-hidden={!showAiModelError}
                      >
                        <div className="cf-auth-error-collapse-inner">
                          <p
                            className="cf-auth-field-error"
                            id="settingsAiModelError"
                            role={showAiModelError ? 'alert' : undefined}
                          >
                            {lastAiErrorsRef.current.model}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="cf-auth-field">
                      <div className="cf-auth-pw-wrap">
                        <input
                          ref={aiApiKeyRef}
                          id="settingsAiApiKeyInput"
                          type={showAiApiKey ? 'text' : 'password'}
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${showAiApiKeyError ? ' is-invalid' : ''
                            }`}
                          placeholder={
                            isSameProviderAsSaved && agentConfig.api_key_hint
                              ? agentConfig.api_key_hint
                              : t('settings.agentConfig.apiKeyPlaceholder')
                          }
                          aria-label={t('settings.agentConfig.apiKeyLabel')}
                          autoComplete="off"
                          value={aiApiKey}
                          disabled={submitting}
                          aria-invalid={showAiApiKeyError}
                          aria-describedby={showAiApiKeyError ? 'settingsAiApiKeyError' : undefined}
                          onChange={(e) => {
                            setAiApiKey(e.target.value);
                            clearAiError();
                          }}
                        />
                        <button
                          type="button"
                          className="cf-auth-pw-toggle"
                          tabIndex={-1}
                          disabled={submitting}
                          title={
                            showAiApiKey
                              ? t('settings.agentConfig.hideApiKey')
                              : t('settings.agentConfig.showApiKey')
                          }
                          aria-label={
                            showAiApiKey
                              ? t('settings.agentConfig.hideApiKey')
                              : t('settings.agentConfig.showApiKey')
                          }
                          onClick={() => setShowAiApiKey((prev) => !prev)}
                        >
                          {showAiApiKey ? <EyeSlashIcon /> : <EyeIcon />}
                        </button>
                      </div>
                      <div
                        className={`cf-auth-error-collapse${showAiApiKeyError ? ' is-open' : ''}`}
                        aria-hidden={!showAiApiKeyError}
                      >
                        <div className="cf-auth-error-collapse-inner">
                          <p
                            className="cf-auth-field-error"
                            id="settingsAiApiKeyError"
                            role={showAiApiKeyError ? 'alert' : undefined}
                          >
                            {lastAiErrorsRef.current.apiKey}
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
                    className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-primary-ghost${submitting ? ' is-loading' : ''
                      }`}
                    id="confirmSaveAgentConfigBtn"
                    disabled={submitting}
                    aria-busy={submitting || undefined}
                  >
                    <span>{t('settings.agentConfig.saveAction')}</span>
                  </button>
                </div>
              </form>
            ) : mountedModal === 'deleteAgentConfig' ? (
              <div
                className="cf-confirm-card cf-settings-modal-card"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="deleteAgentConfigModalTitle"
                aria-describedby="deleteAgentConfigModalDesc"
              >
                <div className="cf-confirm-header">
                  <h3 className="cf-confirm-title" id="deleteAgentConfigModalTitle">
                    {t('settings.agentConfig.deleteModalTitle')}
                  </h3>
                </div>

                <div className="cf-confirm-body">
                  <p className="cf-confirm-desc" id="deleteAgentConfigModalDesc">
                    {t('settings.agentConfig.deleteModalDesc')}
                  </p>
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
                    type="button"
                    className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-danger-ghost${submitting ? ' is-loading' : ''
                      }`}
                    id="confirmDeleteAgentConfigBtn"
                    disabled={submitting}
                    aria-busy={submitting || undefined}
                    onClick={() => void handleDeleteAgentConfig()}
                  >
                    <span>{t('settings.agentConfig.deleteAction')}</span>
                  </button>
                </div>
              </div>
            ) : mountedModal === 'password' ? (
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
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${pwErrorField === 'current' ? ' is-invalid' : ''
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
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${pwErrorField === 'next' ? ' is-invalid' : ''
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
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${pwErrorField === 'confirm' ? ' is-invalid' : ''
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
                    className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-primary-ghost${submitting ? ' is-loading' : ''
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
                          className={`cf-auth-single-input cf-settings-modal-input cf-auth-single-input--pw${showDeleteError ? ' is-invalid' : ''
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
                    className={`cf-kumo-btn cf-kumo-btn-sm cf-modal-footer-btn cf-kumo-btn-danger-ghost${submitting ? ' is-loading' : ''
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
