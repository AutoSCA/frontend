import { getMessages, t, type Locale } from '../locales';
import type { SandboxGroup, SandboxItem, StatusInfo } from '../types';

export function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatScheduleTime(hour: number | string, locale?: Locale): string {
  const n = Number(hour);
  if (Number.isNaN(n) || n < 1 || n > 24) return `${hour}:00`;
  const isAm = n === 24 || n < 12;
  const hour12 = n === 24 || n === 12 ? 12 : n > 12 ? n - 12 : n;
  const period = t(isAm ? 'scheduler.periodAm' : 'scheduler.periodPm', undefined, locale);
  const hourText = t('scheduler.hourUnit', { hour: hour12 }, locale);
  return `${period} ${hourText}`;
}

export function getFailedStepDesc(step: number, locale?: Locale): string {
  const failedSteps = getMessages(locale).sandbox.failedSteps as Record<number, string>;
  return failedSteps[step] ?? t('sandbox.failedStepFallback', { step }, locale);
}

export function normalizeGithubUrl(rawInput: string): string {
  const val = rawInput.trim();
  if (/^https?:\/\//i.test(val)) return val;
  if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(val)) {
    return `https://github.com/${val}`;
  }
  return val;
}

export function isValidGithubInput(rawInput: string): boolean {
  const val = rawInput.trim();
  return Boolean(val && (val.includes('github.com') || /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(val)));
}

export function formatRepoName(url: string): string {
  return String(url || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
}

export function getRepoAvatarUrl(url: string): string | null {
  const owner = formatRepoName(url).split('/')[0] || '';
  if (!/^[A-Za-z0-9-]+$/.test(owner)) return null;
  return `https://github.com/${encodeURIComponent(owner)}.png?size=64`;
}

export function parseStatus(raw: string | number | undefined | null, locale?: Locale): StatusInfo {
  const steps = getMessages(locale).sandbox.steps as Record<number, string>;
  const n = Number(raw);
  if (Number.isNaN(n) || n === 0) {
    return {
      code: 0,
      group: 'running',
      desc: steps[0],
      step: 0,
      failedStep: null,
      canPdf: false,
      canDelete: false,
    };
  }
  if (n >= 1 && n <= 6) {
    return {
      code: n,
      group: 'running',
      desc: steps[n],
      step: n,
      failedStep: null,
      canPdf: false,
      canDelete: false,
    };
  }
  if (n === 7) {
    return {
      code: 7,
      group: 'completed',
      desc: steps[7],
      step: 7,
      failedStep: null,
      canPdf: true,
      canDelete: true,
    };
  }

  const failedStep = n >= 10 && n % 10 === 0 ? n / 10 : Math.min(6, Math.max(1, Math.floor(n / 10)));
  return {
    code: n,
    group: 'failed',
    desc: getFailedStepDesc(failedStep, locale),
    step: failedStep,
    failedStep,
    canPdf: false,
    canRetry: true,
    canDelete: n >= 7,
  };
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num <= 0) return null;
    return num < 1e12 ? num * 1000 : num;
  }
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? null : ms;
}

function compareNullableDesc(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

const SHORT_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const FULL_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
  timeZoneName: 'short',
});

export interface FormattedLocalDateTime {
  iso: string;
  short: string;
  full: string;
}

export function formatLocalDateTime(value: unknown): FormattedLocalDateTime | null {
  const ms = parseTimestampMs(value);
  if (ms === null) return null;
  const date = new Date(ms);
  return {
    iso: date.toISOString(),
    short: SHORT_DATE_TIME_FORMATTER.format(date),
    full: FULL_DATE_TIME_FORMATTER.format(date),
  };
}

export function compareSandboxItems(a: SandboxItem, b: SandboxItem, group: SandboxGroup): number {
  const aCreated = parseTimestampMs(a.created_at);
  const bCreated = parseTimestampMs(b.created_at);

  if (group === 'running') {
    const primary = compareNullableDesc(aCreated, bCreated);
    if (primary !== 0) return primary;
  } else {
    const aCompleted = parseTimestampMs(a.completed_at);
    const bCompleted = parseTimestampMs(b.completed_at);
    const primary = compareNullableDesc(aCompleted, bCompleted);
    if (primary !== 0) return primary;
    const fallback = compareNullableDesc(aCreated, bCreated);
    if (fallback !== 0) return fallback;
  }

  return String(a.sandbox_uuid ?? '').localeCompare(String(b.sandbox_uuid ?? ''));
}

export function cleanReportFileList(files?: string[] | null): string[] {
  const normalized = (files ?? []).filter(Boolean).map((f) => String(f).replaceAll('\\', '/').replace(/^\.\//, ''));
  const relatives = normalized.filter((f) => !/^(?:[A-Za-z]:\/|\/)/.test(f));
  return [
    ...new Set(
      normalized.map((file) => {
        if (!/^(?:[A-Za-z]:\/|\/)/.test(file)) return file;
        const matched = relatives.find((rel) => file.endsWith(`/${rel}`));
        return matched ?? (file.split('/').pop() || file);
      })
    ),
  ];
}

export function compareSemverDesc(a: string, b: string): number {
  const pa = String(a)
    .replace(/^v/i, '')
    .split(/[.-]/)
    .map((x) => (Number.isNaN(Number(x)) ? x : Number(x)));
  const pb = String(b)
    .replace(/^v/i, '')
    .split(/[.-]/)
    .map((x) => (Number.isNaN(Number(x)) ? x : Number(x)));
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va === vb) continue;
    if (typeof va === 'number' && typeof vb === 'number') return vb - va;
    return String(vb).localeCompare(String(va));
  }
  return 0;
}

export function pickRecommendedFixes(
  fixedVersions?: string[] | null,
  installedVersion?: string | null,
  locale?: Locale
): string[] {
  const uniqueFixes = [...new Set((fixedVersions ?? []).filter(Boolean))];
  if (uniqueFixes.length === 0) return [];
  const installedMajor = String(installedVersion ?? '').replace(/^v/i, '').split('.')[0];
  const sameMajor = uniqueFixes
    .filter((v) => String(v).replace(/^v/i, '').split('.')[0] === installedMajor)
    .sort(compareSemverDesc);
  if (sameMajor.length > 0) return [t('report.version.orAbove', { version: sameMajor[0] }, locale)];

  const byMajor = new Map<string, string>();
  for (const v of uniqueFixes.sort(compareSemverDesc)) {
    const major = String(v).replace(/^v/i, '').split('.')[0];
    if (!byMajor.has(major)) byMajor.set(major, v);
  }
  return [...byMajor.values()].slice(0, 2).map((v) => t('report.version.orAbove', { version: v }, locale));
}

const HTTP_STATUS_HEADINGS: Record<number, string> = {
  400: '400 Bad Request',
  401: '401 Unauthorized',
  403: '403 Forbidden',
  404: '404 Not Found',
  429: '429 Too Many Requests',
  500: '500 Internal Server Error',
  502: '502 Bad Gateway',
  503: '503 Service Unavailable',
  504: '504 Gateway Timeout',
  520: '520 Unknown Error',
  521: '521 Web Server Is Down',
  522: '522 Connection Timed Out',
  523: '523 Origin Is Unreachable',
  524: '524 A Timeout Occurred',
};

export function getHttpStatusHeading(status: number | null | undefined): string | null {
  if (typeof status !== 'number' || !Number.isInteger(status)) return null;
  if (HTTP_STATUS_HEADINGS[status]) return HTTP_STATUS_HEADINGS[status];
  if (status >= 400 && status <= 499) return `${status} Client Error`;
  if (status >= 500 && status <= 599) return `${status} Service Unavailable`;
  return null;
}
