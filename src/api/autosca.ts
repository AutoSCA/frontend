import { API_ENDPOINTS, getOrCreateGuestUserUuid } from '../constants/api';
import { t } from '../locales';
import type {
  AgentConfig,
  AgentJobItem,
  AgentProvider,
  PaginationMeta,
  ScannerGroup,
  ScannerItem,
  SchedulerCounts,
  SchedulerItem,
  StatusCounts,
} from '../types';
import { normalizeGithubUrl } from '../utils/format';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiEnvelope<T = unknown> {
  result: boolean;
  code?: string;
  data?: T;
  error?: string;
  scanner_uuid?: string;
  scanner_status?: string | number;
  created_at?: number | string | null;
  completed_at?: number | string | null;
  download_url?: string;
  pagination?: PaginationMeta;
  counts?: StatusCounts | SchedulerCounts;
}

export interface ListQueryParams {
  page?: number;
  limit?: number;
  status?: 'all' | ScannerGroup | 'active' | 'inactive';
  q?: string;
}

function buildUrl(baseUrl: string, query: Record<string, string | number | undefined | null> = {}): string {
  const isRelative = baseUrl.startsWith('/');
  const u = isRelative ? new URL(baseUrl, window.location.origin) : new URL(baseUrl);
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      u.searchParams.set(k, String(v));
    }
  });
  return isRelative ? `${u.pathname}${u.search}${u.hash}` : u.toString();
}

async function parseJsonSafe<T = unknown>(res: Response): Promise<ApiEnvelope<T>> {
  try {
    return (await res.json()) as ApiEnvelope<T>;
  } catch {
    return { result: false };
  }
}

function extractErrorCode(data: ApiEnvelope<unknown>): string | undefined {
  return typeof data?.code === 'string' && data.code.trim() ? data.code.trim() : undefined;
}

function extractServerMessage(data: ApiEnvelope<unknown>): string | undefined {
  if (typeof data?.data === 'string' && data.data.trim()) return data.data.trim();
  if (typeof data?.error === 'string' && data.error.trim()) return data.error.trim();
  return undefined;
}

function createApiError(
  status: number,
  fallbackKey: Parameters<typeof t>[0],
  isAuthenticated = false,
  data?: ApiEnvelope<unknown>
): ApiError {
  const code = data ? extractErrorCode(data) : undefined;
  if (isAuthenticated && status === 401) {
    return new ApiError(t('auth.toast.sessionExpired'), status, code);
  }
  return new ApiError(t(fallbackKey, { status }), status, code);
}

// =========================================================================
// Scanner APIs
// =========================================================================

export async function apiPostScanner(githubUrl: string, isAuthenticated = false): Promise<ApiEnvelope> {
  const normalizedUrl = normalizeGithubUrl(githubUrl);
  const body: Record<string, string> = { github_url: normalizedUrl };
  if (!isAuthenticated) {
    body.user_uuid = getOrCreateGuestUserUuid();
  }

  const res = await fetch(API_ENDPOINTS.POST_SCANNER, {
    method: 'POST',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.postScannerFailed', isAuthenticated, data);
  }
  return data;
}

export async function apiGetScannerList(
  isAuthenticated = false,
  params: ListQueryParams = {}
): Promise<ApiEnvelope<ScannerItem[]> & { counts?: StatusCounts }> {
  const query: Record<string, string | number | undefined> = {
    page: params.page,
    limit: params.limit,
    status: params.status,
    q: params.q,
  };
  if (!isAuthenticated) {
    query.user_uuid = getOrCreateGuestUserUuid();
  }
  const url = buildUrl(API_ENDPOINTS.GET_SCANNER_LIST, query);
  const res = await fetch(url, {
    method: 'GET',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    cache: 'no-store',
  });
  const data = (await parseJsonSafe<ScannerItem[]>(res)) as ApiEnvelope<ScannerItem[]> & {
    counts?: StatusCounts;
  };
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.getListFailed', isAuthenticated, data);
  }
  return data;
}

export interface RunningScannerStatusItem {
  scanner_uuid: string;
  scanner_status: string | number;
  created_at?: number | string | null;
}

export async function apiGetScannerStatus(
  isAuthenticated = false
): Promise<ApiEnvelope<RunningScannerStatusItem[]>> {
  const url = isAuthenticated
    ? API_ENDPOINTS.GET_SCANNER_STATUS
    : buildUrl(API_ENDPOINTS.GET_SCANNER_STATUS, { user_uuid: getOrCreateGuestUserUuid() });
  const res = await fetch(url, {
    method: 'GET',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    cache: 'no-store',
  });
  const data = await parseJsonSafe<RunningScannerStatusItem[]>(res);
  if (!res.ok || !data.result) {
    throw new ApiError('', res.status, extractErrorCode(data));
  }
  return data;
}

export async function apiGetScannerReportPdf(scannerUuid: string): Promise<ApiEnvelope> {
  const url = buildUrl(API_ENDPOINTS.GET_SCANNER_REPORT_PDF, { scanner_uuid: scannerUuid });
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.getPdfFailed', true, data);
  }
  return data;
}

export async function apiGetScannerReport(
  scannerUuid: string,
  isAuthenticated = false
): Promise<ApiEnvelope<Record<string, unknown>>> {
  const url = isAuthenticated
    ? buildUrl(API_ENDPOINTS.GET_SCANNER_REPORT, { scanner_uuid: scannerUuid })
    : buildUrl(API_ENDPOINTS.GET_SCANNER_REPORT, {
        scanner_uuid: scannerUuid,
        user_uuid: getOrCreateGuestUserUuid(),
      });
  const res = await fetch(url, {
    method: 'GET',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    cache: 'no-store',
  });
  const data = await parseJsonSafe<Record<string, unknown>>(res);
  if (!res.ok || !data.result) {
    throw new ApiError('', res.status, extractErrorCode(data));
  }
  return data;
}

export async function apiDeleteScanner(
  scannerUuid: string,
  isAuthenticated = false
): Promise<ApiEnvelope> {
  const url = isAuthenticated
    ? buildUrl(API_ENDPOINTS.DELETE_SCANNER, { scanner_uuid: scannerUuid })
    : buildUrl(API_ENDPOINTS.DELETE_SCANNER, {
        scanner_uuid: scannerUuid,
        user_uuid: getOrCreateGuestUserUuid(),
      });
  const res = await fetch(url, {
    method: 'DELETE',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.deleteScannerFailed', isAuthenticated, data);
  }
  return data;
}

// =========================================================================
// Scheduler APIs
// =========================================================================

export async function apiPostScheduler(params: {
  githubUrl: string;
  schedulerDay: number;
  schedulerTime: number;
}): Promise<ApiEnvelope> {
  const normalizedUrl = normalizeGithubUrl(params.githubUrl);
  const res = await fetch(API_ENDPOINTS.POST_SCHEDULER, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      github_url: normalizedUrl,
      scheduler_day: Number(params.schedulerDay),
      scheduler_time: Number(params.schedulerTime),
    }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.postSchedulerFailed', true, data);
  }
  return data;
}

export async function apiGetSchedulerList(
  params: ListQueryParams = {}
): Promise<ApiEnvelope<SchedulerItem[]> & { counts?: SchedulerCounts }> {
  const url = buildUrl(API_ENDPOINTS.GET_SCHEDULER_LIST, {
    page: params.page,
    limit: params.limit,
    status: params.status,
    q: params.q,
  });
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await parseJsonSafe<SchedulerItem[]>(res)) as ApiEnvelope<SchedulerItem[]> & {
    counts?: SchedulerCounts;
  };
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.getSchedulerListFailed', true, data);
  }
  return data;
}

export async function apiPatchScheduler(
  schedulerUuid: string,
  payload: {
    githubUrl?: string;
    schedulerDay?: number;
    schedulerTime?: number;
    schedulerStatus?: number;
  }
): Promise<ApiEnvelope> {
  const body: Record<string, unknown> = { scheduler_uuid: schedulerUuid };
  if (payload.githubUrl !== undefined) body.github_url = normalizeGithubUrl(payload.githubUrl);
  if (payload.schedulerDay !== undefined) body.scheduler_day = Number(payload.schedulerDay);
  if (payload.schedulerTime !== undefined) body.scheduler_time = Number(payload.schedulerTime);
  if (payload.schedulerStatus !== undefined) body.scheduler_status = Number(payload.schedulerStatus);

  const res = await fetch(API_ENDPOINTS.PATCH_SCHEDULER, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.patchSchedulerFailed', true, data);
  }
  return data;
}

export async function apiDeleteScheduler(schedulerUuid: string): Promise<ApiEnvelope> {
  const url = buildUrl(API_ENDPOINTS.DELETE_SCHEDULER, { scheduler_uuid: schedulerUuid });
  const res = await fetch(url, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.deleteSchedulerFailed', true, data);
  }
  return data;
}

// =========================================================================
// Agent & Agent Config (BYOK) APIs
// =========================================================================

export async function apiPostAgent(scannerUuid: string): Promise<ApiEnvelope<AgentJobItem>> {
  const res = await fetch(API_ENDPOINTS.POST_AGENT, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scanner_uuid: scannerUuid }),
  });
  const data = await parseJsonSafe<AgentJobItem>(res);
  if (!res.ok || !data.result) {
    const code = extractErrorCode(data);
    if (code === 'AGENT_CONFIG_REQUIRED') {
      throw new ApiError(t('toast.agentConfigRequired'), res.status, code);
    }
    throw createApiError(res.status, 'api.postAgentFailed', true, data);
  }
  return data;
}

export async function apiGetAgentList(
  params: ListQueryParams = {}
): Promise<ApiEnvelope<AgentJobItem[]> & { counts?: StatusCounts }> {
  const url = buildUrl(API_ENDPOINTS.GET_AGENT_LIST, {
    page: params.page,
    limit: params.limit,
    status: params.status,
    q: params.q,
  });
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await parseJsonSafe<AgentJobItem[]>(res)) as ApiEnvelope<AgentJobItem[]> & {
    counts?: StatusCounts;
  };
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.getAgentListFailed', true, data);
  }
  return data;
}

export async function apiGetAgentStatus(): Promise<ApiEnvelope<AgentJobItem[]>> {
  const res = await fetch(API_ENDPOINTS.GET_AGENT_STATUS, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<AgentJobItem[]>(res);
  if (!res.ok || !data.result) {
    throw new ApiError('', res.status, extractErrorCode(data));
  }
  return data;
}

export async function apiGetAgentReport(
  scannerUuid: string
): Promise<ApiEnvelope<Record<string, unknown>>> {
  const url = buildUrl(API_ENDPOINTS.GET_AGENT_REPORT, { scanner_uuid: scannerUuid });
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<Record<string, unknown>>(res);
  if (!res.ok || !data.result) {
    throw new ApiError('', res.status, extractErrorCode(data));
  }
  return data;
}

export async function apiGetAgentReportPdf(scannerUuid: string): Promise<ApiEnvelope> {
  const url = buildUrl(API_ENDPOINTS.GET_AGENT_REPORT_PDF, { scanner_uuid: scannerUuid });
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.getPdfFailed', true, data);
  }
  return data;
}

export async function apiDeleteAgent(scannerUuid: string): Promise<ApiEnvelope> {
  const url = buildUrl(API_ENDPOINTS.DELETE_AGENT, { scanner_uuid: scannerUuid });
  const res = await fetch(url, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.deleteAgentFailed', true, data);
  }
  return data;
}

export async function apiGetAgentConfig(): Promise<AgentConfig> {
  const res = await fetch(API_ENDPOINTS.GET_AGENT_CONFIG, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<AgentConfig>(res);
  if (!res.ok || !data.result || !data.data) {
    throw createApiError(res.status, 'api.getAgentConfigFailed', true, data);
  }
  return data.data;
}

export async function apiPutAgentConfig(payload: {
  provider: AgentProvider;
  model: string;
  api_key?: string;
}): Promise<AgentConfig> {
  const body: Record<string, string> = {
    provider: payload.provider,
    model: payload.model.trim(),
  };
  if (payload.api_key !== undefined && payload.api_key.trim() !== '') {
    body.api_key = payload.api_key.trim();
  }

  const res = await fetch(API_ENDPOINTS.PUT_AGENT_CONFIG, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await parseJsonSafe<AgentConfig>(res);
  if (!res.ok || !data.result || !data.data) {
    const code = extractErrorCode(data);
    if (res.status === 401) {
      throw new ApiError(t('auth.toast.sessionExpired'), res.status, code);
    }
    const serverMsg = extractServerMessage(data);
    throw new ApiError(
      serverMsg || t('api.putAgentConfigFailed', { status: res.status }),
      res.status,
      code
    );
  }
  return data.data;
}

export async function apiDeleteAgentConfig(): Promise<void> {
  const res = await fetch(API_ENDPOINTS.DELETE_AGENT_CONFIG, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw createApiError(res.status, 'api.deleteAgentConfigFailed', true, data);
  }
}
