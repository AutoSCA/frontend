import { appConfig } from '../config';

const STORAGE_KEY_USER_UUID = 'user_uuid';

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function getOrCreateGuestUserUuid(): string {
  try {
    try {
      localStorage.removeItem(STORAGE_KEY_USER_UUID);
    } catch {
      // ignore legacy cleanup failures
    }
    const saved = sessionStorage.getItem(STORAGE_KEY_USER_UUID);
    if (saved && saved.trim()) return saved.trim();
    const created = generateUuid();
    sessionStorage.setItem(STORAGE_KEY_USER_UUID, created);
    return created;
  } catch {
    return generateUuid();
  }
}

const { origin: API_ORIGIN, sessionBase: SESSION_API_BASE } = appConfig.api;

export const API_ENDPOINTS = {
  // Scanner
  POST_SCANNER: `${SESSION_API_BASE}/autosca-post-scanner`,
  GET_SCANNER_LIST: `${SESSION_API_BASE}/autosca-get-scanner-list`,
  GET_SCANNER_STATUS: `${SESSION_API_BASE}/autosca-get-scanner-status`,
  GET_SCANNER_REPORT: `${SESSION_API_BASE}/autosca-get-scanner-report`,
  GET_SCANNER_REPORT_PDF: `${SESSION_API_BASE}/autosca-get-scanner-report-pdf`,
  DELETE_SCANNER: `${SESSION_API_BASE}/autosca-delete-scanner`,

  // Agent
  POST_AGENT: `${SESSION_API_BASE}/autosca-post-agent`,
  GET_AGENT_LIST: `${SESSION_API_BASE}/autosca-get-agent-list`,
  GET_AGENT_STATUS: `${SESSION_API_BASE}/autosca-get-agent-status`,
  GET_AGENT_REPORT: `${SESSION_API_BASE}/autosca-get-agent-report`,
  GET_AGENT_REPORT_PDF: `${SESSION_API_BASE}/autosca-get-agent-report-pdf`,
  DELETE_AGENT: `${SESSION_API_BASE}/autosca-delete-agent`,
  GET_AGENT_CONFIG: `${SESSION_API_BASE}/autosca-get-agent-config`,
  PUT_AGENT_CONFIG: `${SESSION_API_BASE}/autosca-put-agent-config`,
  DELETE_AGENT_CONFIG: `${SESSION_API_BASE}/autosca-delete-agent-config`,

  // Scheduler
  POST_SCHEDULER: `${SESSION_API_BASE}/autosca-post-scheduler`,
  GET_SCHEDULER_LIST: `${SESSION_API_BASE}/autosca-get-scheduler-list`,
  PATCH_SCHEDULER: `${SESSION_API_BASE}/autosca-patch-scheduler`,
  DELETE_SCHEDULER: `${SESSION_API_BASE}/autosca-delete-scheduler`,

  // Auth
  POST_AUTH_SEND_CODE: `${API_ORIGIN}/autosca-post-auth-send-code`,
  POST_AUTH_VERIFY_CODE: `${API_ORIGIN}/autosca-post-auth-verify-code`,
  POST_AUTH_SIGNUP: `${API_ORIGIN}/autosca-post-auth-signup`,
  POST_AUTH_RESET_PASSWORD: `${API_ORIGIN}/autosca-post-auth-reset-password`,
  POST_AUTH_LOGIN: `${SESSION_API_BASE}/autosca-post-auth-login`,
  GET_AUTH_ME: `${SESSION_API_BASE}/autosca-get-auth-me`,
  POST_AUTH_LOGOUT: `${SESSION_API_BASE}/autosca-post-auth-logout`,
  POST_AUTH_CHANGE_PASSWORD: `${SESSION_API_BASE}/autosca-post-auth-change-password`,
  POST_AUTH_DELETE_ACCOUNT: `${SESSION_API_BASE}/autosca-post-auth-delete-account`,
} as const;

export const PRIVACY_POLICY_URL: string = appConfig.site.privacyPolicyUrl;
export const LIST_PAGE_SIZE: number = appConfig.pagination.listPageSize;
export const POLL_INTERVAL_MS: number = appConfig.polling.intervalMs;
export const HOURLY_REFRESH_SECOND: number = appConfig.polling.hourlyRefreshSecond;
