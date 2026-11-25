import { API_ENDPOINTS, getOrCreateGuestUserUuid } from '../constants/api';
import { t } from '../locales';
import type { SandboxItem, SchedulerItem } from '../types';
import { normalizeGithubUrl } from '../utils/format';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface ApiEnvelope<T = unknown> {
  result: boolean;
  data?: T;
  error?: string;
  sandbox_status?: string | number;
  created_at?: number | string | null;
  completed_at?: number | string | null;
  download_url?: string;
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

export async function apiPostSandbox(githubUrl: string, isAuthenticated = false): Promise<ApiEnvelope> {
  const normalizedUrl = normalizeGithubUrl(githubUrl);
  const body: Record<string, string> = { github_url: normalizedUrl };
  if (!isAuthenticated) {
    body.user_uuid = getOrCreateGuestUserUuid();
  }

  const res = await fetch(API_ENDPOINTS.POST_SANDBOX, {
    method: 'POST',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.postSandboxFailed', { status: res.status })), res.status);
  }
  return data;
}

export async function apiGetSandboxList(isAuthenticated = false): Promise<ApiEnvelope<SandboxItem[]>> {
  const url = isAuthenticated
    ? API_ENDPOINTS.GET_LIST
    : buildUrl(API_ENDPOINTS.GET_LIST, { user_uuid: getOrCreateGuestUserUuid() });
  const res = await fetch(url, {
    method: 'GET',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    cache: 'no-store',
  });
  const data = await parseJsonSafe<SandboxItem[]>(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.getListFailed', { status: res.status })), res.status);
  }
  return data;
}

export interface RunningSandboxStatusItem {
  sandbox_uuid: string;
  sandbox_status: string | number;
  created_at?: number | string | null;
}

export async function apiGetSandboxStatus(
  isAuthenticated = false
): Promise<ApiEnvelope<RunningSandboxStatusItem[]>> {
  const url = isAuthenticated
    ? API_ENDPOINTS.GET_STATUS
    : buildUrl(API_ENDPOINTS.GET_STATUS, { user_uuid: getOrCreateGuestUserUuid() });
  const res = await fetch(url, {
    method: 'GET',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    cache: 'no-store',
  });
  const data = await parseJsonSafe<RunningSandboxStatusItem[]>(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.getStatusFailed', { status: res.status })), res.status);
  }
  return data;
}

export async function apiGetReportPdf(sandboxUuid: string): Promise<ApiEnvelope> {
  const url = buildUrl(API_ENDPOINTS.GET_PDF, { sandbox_uuid: sandboxUuid });
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.getPdfFailed', { status: res.status })), res.status);
  }
  return data;
}

export async function apiGetReport(
  sandboxUuid: string,
  isAuthenticated = false
): Promise<ApiEnvelope<Record<string, unknown>>> {
  const url = isAuthenticated
    ? buildUrl(API_ENDPOINTS.GET_REPORT, { sandbox_uuid: sandboxUuid })
    : buildUrl(API_ENDPOINTS.GET_REPORT, {
        sandbox_uuid: sandboxUuid,
        user_uuid: getOrCreateGuestUserUuid(),
      });
  const res = await fetch(url, {
    method: 'GET',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
    cache: 'no-store',
  });
  const data = await parseJsonSafe<Record<string, unknown>>(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.getReportFailed', { status: res.status })), res.status);
  }
  return data;
}

export async function apiDeleteSandbox(
  sandboxUuid: string,
  isAuthenticated = false
): Promise<ApiEnvelope> {
  const url = isAuthenticated
    ? buildUrl(API_ENDPOINTS.DELETE_SANDBOX, { sandbox_uuid: sandboxUuid })
    : buildUrl(API_ENDPOINTS.DELETE_SANDBOX, {
        sandbox_uuid: sandboxUuid,
        user_uuid: getOrCreateGuestUserUuid(),
      });
  const res = await fetch(url, {
    method: 'DELETE',
    ...(isAuthenticated ? { credentials: 'include' as const } : {}),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.deleteSandboxFailed', { status: res.status })), res.status);
  }
  return data;
}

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
    throw new ApiError(String(data.data || data.error || t('api.postSchedulerFailed', { status: res.status })), res.status);
  }
  return data;
}

export async function apiGetSchedulerList(): Promise<ApiEnvelope<SchedulerItem[]>> {
  const res = await fetch(API_ENDPOINTS.GET_SCHEDULER_LIST, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<SchedulerItem[]>(res);
  if (!res.ok || !data.result) {
    throw new ApiError(String(data.data || data.error || t('api.getSchedulerListFailed', { status: res.status })), res.status);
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
    throw new ApiError(String(data.data || data.error || t('api.patchSchedulerFailed', { status: res.status })), res.status);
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
    throw new ApiError(String(data.data || data.error || t('api.deleteSchedulerFailed', { status: res.status })), res.status);
  }
  return data;
}
