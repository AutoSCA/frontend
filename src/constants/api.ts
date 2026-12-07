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

const SESSION_API_BASE = import.meta.env.DEV ? '/api-auth' : 'https://api.autosca.cloud';

export const API_ENDPOINTS = {
  POST_SANDBOX: `${SESSION_API_BASE}/gachon-p-project-sca-post-sandbox`,
  GET_PDF: `${SESSION_API_BASE}/gachon-p-project-sca-get-report-pdf`,
  GET_STATUS: `${SESSION_API_BASE}/gachon-p-project-sca-get-sandbox-status`,
  GET_LIST: `${SESSION_API_BASE}/gachon-p-project-sca-get-sandbox-list`,
  DELETE_SANDBOX: `${SESSION_API_BASE}/gachon-p-project-sca-delete-sandbox`,
  GET_REPORT: `${SESSION_API_BASE}/gachon-p-project-sca-get-report`,
  POST_AGENT: `${SESSION_API_BASE}/gachon-p-project-sca-post-agent`,
  GET_AGENT_LIST: `${SESSION_API_BASE}/gachon-p-project-sca-get-agent-list`,
  GET_AGENT_STATUS: `${SESSION_API_BASE}/gachon-p-project-sca-get-agent-status`,
  GET_AGENT_REPORT: `${SESSION_API_BASE}/gachon-p-project-sca-get-agent-report`,
  DELETE_AGENT: `${SESSION_API_BASE}/gachon-p-project-sca-delete-agent`,
  POST_SCHEDULER: `${SESSION_API_BASE}/gachon-p-project-sca-post-scheduler`,
  GET_SCHEDULER_LIST: `${SESSION_API_BASE}/gachon-p-project-sca-get-scheduler-list`,
  PATCH_SCHEDULER: `${SESSION_API_BASE}/gachon-p-project-sca-patch-scheduler`,
  DELETE_SCHEDULER: `${SESSION_API_BASE}/gachon-p-project-sca-delete-scheduler`,
  POST_AUTH_SEND_CODE: 'https://api.autosca.cloud/gachon-p-project-sca-post-auth-send-code',
  POST_AUTH_VERIFY_CODE: 'https://api.autosca.cloud/gachon-p-project-sca-post-auth-verify-code',
  POST_AUTH_SIGNUP: 'https://api.autosca.cloud/gachon-p-project-sca-post-auth-signup',
  POST_AUTH_RESET_PASSWORD: 'https://api.autosca.cloud/gachon-p-project-sca-post-auth-reset-password',
  POST_AUTH_LOGIN: `${SESSION_API_BASE}/gachon-p-project-sca-post-auth-login`,
  GET_AUTH_ME: `${SESSION_API_BASE}/gachon-p-project-sca-get-auth-me`,
  POST_AUTH_LOGOUT: `${SESSION_API_BASE}/gachon-p-project-sca-post-auth-logout`,
  POST_AUTH_CHANGE_PASSWORD: `${SESSION_API_BASE}/gachon-p-project-sca-post-auth-change-password`,
  POST_AUTH_DELETE_ACCOUNT: `${SESSION_API_BASE}/gachon-p-project-sca-post-auth-delete-account`,
} as const;

export const PRIVACY_POLICY_URL = 'https://github.com/AutoSCA/privacy-policy/blob/main/README.md';

export const POLL_INTERVAL_MS = 500;
export const HOURLY_REFRESH_SECOND = 10;
