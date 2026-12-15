import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiError,
  apiDeleteAgent,
  apiDeleteScanner,
  apiDeleteScheduler,
  apiGetAgentList,
  apiGetAgentReport,
  apiGetAgentReportPdf,
  apiGetAgentStatus,
  apiGetScannerList,
  apiGetScannerReport,
  apiGetScannerReportPdf,
  apiGetScannerStatus,
  apiGetSchedulerList,
  apiPatchScheduler,
  apiPostAgent,
  apiPostScanner,
  apiPostScheduler,
} from '../api/autosca';
import { HOURLY_REFRESH_SECOND, LIST_PAGE_SIZE, POLL_INTERVAL_MS } from '../constants/api';
import type {
  AgentJobItem,
  AgentPhase,
  AiFailedItem,
  AiVerificationQueueItem,
  AiVerifiedReportItem,
  AiVerifyPhase,
  NormalizedAiReport,
  NormalizedReport,
  PaginationMeta,
  ScannerGroup,
  ScannerItem,
  SchedulerCounts,
  SchedulerItem,
  StatusCounts,
} from '../types';
import { normalizeAiReportPayload } from '../utils/aiReport';
import { getHttpStatusHeading, normalizeGithubUrl, parseStatus } from '../utils/format';
import { normalizeReportPayload } from '../utils/report';
import { useAuth } from './AuthContext';
import { useI18n } from './I18nContext';
import { useToast } from './ToastContext';

function getMsUntilNextHourlyRefresh(now = new Date()): number {
  const next = new Date(now.getTime());
  next.setMinutes(0, HOURLY_REFRESH_SECOND, 0);
  if (next.getTime() <= now.getTime() + 500) {
    next.setHours(next.getHours() + 1);
  }
  return next.getTime() - now.getTime();
}

function getHourKey(d = new Date()): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`;
}

const ACTIVE_AGENT_PHASES: ReadonlySet<AgentPhase> = new Set([
  'queued',
  'report',
  'source',
  'indexing',
  'verifying',
  'saving',
]);

function isActiveAgentPhase(phase: string | undefined | null): phase is AiVerifyPhase {
  return Boolean(phase && ACTIVE_AGENT_PHASES.has(phase as AgentPhase));
}

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  limit: LIST_PAGE_SIZE,
  total: 0,
  total_pages: 0,
  has_next: false,
  has_prev: false,
};

const EMPTY_STATUS_COUNTS: StatusCounts = {
  all: 0,
  running: 0,
  completed: 0,
  failed: 0,
};

const EMPTY_SCHEDULER_COUNTS: SchedulerCounts = {
  all: 0,
  active: 0,
  inactive: 0,
};

export interface LoadScannerListOptions {
  status?: 'all' | ScannerGroup;
  page?: number;
  limit?: number;
  showLoading?: boolean;
}

export interface LoadAgentListOptions {
  status?: 'all' | ScannerGroup;
  page?: number;
  limit?: number;
  showLoading?: boolean;
}

export interface LoadSchedulerListOptions {
  page?: number;
  limit?: number;
  showLoading?: boolean;
}

interface AppDataContextValue {
  items: ScannerItem[];
  scannerPagination: PaginationMeta;
  aiVerifyingItems: AiVerificationQueueItem[];
  aiCompletedItems: AiVerifiedReportItem[];
  aiFailedItems: AiFailedItem[];
  activeAiUuids: Set<string>;
  agentPagination: PaginationMeta;
  schedulers: SchedulerItem[];
  schedulerPagination: PaginationMeta;
  scannerLoading: boolean;
  scannerLoaded: boolean;
  scannerRevealing: boolean;
  scannerErrorStatus: number | null;
  agentLoading: boolean;
  agentLoaded: boolean;
  agentRevealing: boolean;
  agentErrorStatus: number | null;
  schedulerLoading: boolean;
  schedulerLoaded: boolean;
  schedulerRevealing: boolean;
  schedulerErrorStatus: number | null;
  pending: Set<string>;
  counts: StatusCounts;
  agentCounts: StatusCounts;
  schedulerCounts: SchedulerCounts;
  loadList: (options?: LoadScannerListOptions) => Promise<ScannerItem[]>;
  loadAgentList: (options?: LoadAgentListOptions) => Promise<AgentJobItem[]>;
  loadSchedulerList: (options?: LoadSchedulerListOptions) => Promise<void>;
  createScannerFromUrl: (rawUrl: string) => Promise<boolean>;
  downloadPdf: (uuid: string) => Promise<void>;
  downloadAiPdf: (uuid: string) => Promise<void>;
  retryScanner: (uuid: string) => Promise<void>;
  removeScanner: (uuid: string) => Promise<void>;
  enqueueAiVerification: (uuid: string, githubUrl: string) => Promise<boolean>;
  removeAiReport: (uuid: string) => Promise<void>;
  retryAiFailed: (uuid: string) => Promise<void>;
  removeAiFailed: (uuid: string) => Promise<void>;
  saveScheduler: (params: {
    editingUuid: string | null;
    githubUrl: string;
    schedulerDay: number;
    schedulerTime: number;
  }) => Promise<boolean>;
  toggleSchedulerStatus: (uuid: string, nextChecked: boolean) => Promise<void>;
  runSchedulerNow: (uuid: string) => Promise<void>;
  removeScheduler: (uuid: string) => Promise<void>;
  getCachedReport: (uuid: string) => NormalizedReport | undefined;
  fetchReport: (uuid: string, forceReload?: boolean) => Promise<NormalizedReport>;
  getCachedAiReport: (uuid: string) => NormalizedAiReport | undefined;
  fetchAiReport: (uuid: string, forceReload?: boolean) => Promise<NormalizedAiReport>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();

  const userRef = useRef(user);
  userRef.current = user;

  const [items, setItems] = useState<ScannerItem[]>([]);
  const [scannerPagination, setScannerPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [counts, setCounts] = useState<StatusCounts>(EMPTY_STATUS_COUNTS);

  const [agentItems, setAgentItems] = useState<AgentJobItem[]>([]);
  const [activeAiUuids, setActiveAiUuids] = useState<Set<string>>(() => new Set());
  const [agentPagination, setAgentPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [agentCounts, setAgentCounts] = useState<StatusCounts>(EMPTY_STATUS_COUNTS);

  const [schedulers, setSchedulers] = useState<SchedulerItem[]>([]);
  const [schedulerPagination, setSchedulerPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [schedulerCounts, setSchedulerCounts] = useState<SchedulerCounts>(EMPTY_SCHEDULER_COUNTS);

  const [scannerLoading, setScannerLoading] = useState(true);
  const [scannerLoaded, setScannerLoaded] = useState(false);
  const [scannerRevealing, setScannerRevealing] = useState(false);
  const [scannerErrorStatus, setScannerErrorStatus] = useState<number | null>(null);

  const [agentLoading, setAgentLoading] = useState(false);
  const [agentLoaded, setAgentLoaded] = useState(false);
  const [agentRevealing, setAgentRevealing] = useState(false);
  const [agentErrorStatus, setAgentErrorStatus] = useState<number | null>(null);

  const [schedulerLoading, setSchedulerLoading] = useState(false);
  const [schedulerLoaded, setSchedulerLoaded] = useState(false);
  const [schedulerRevealing, setSchedulerRevealing] = useState(false);
  const [schedulerErrorStatus, setSchedulerErrorStatus] = useState<number | null>(null);

  const [pending, setPending] = useState<Set<string>>(() => new Set());

  const scannerRevealTimerRef = useRef<number | null>(null);
  const agentRevealTimerRef = useRef<number | null>(null);
  const schedulerRevealTimerRef = useRef<number | null>(null);

  const itemsRef = useRef<ScannerItem[]>(items);
  itemsRef.current = items;
  const countsRef = useRef<StatusCounts>(counts);
  countsRef.current = counts;

  const agentItemsRef = useRef<AgentJobItem[]>(agentItems);
  agentItemsRef.current = agentItems;
  const agentCountsRef = useRef<StatusCounts>(agentCounts);
  agentCountsRef.current = agentCounts;
  const activeAiUuidsRef = useRef<Set<string>>(activeAiUuids);
  activeAiUuidsRef.current = activeAiUuids;

  const schedulersRef = useRef<SchedulerItem[]>(schedulers);
  schedulersRef.current = schedulers;
  const pendingRef = useRef<Set<string>>(pending);
  pendingRef.current = pending;

  const scannerLoadingRef = useRef(scannerLoading);
  scannerLoadingRef.current = scannerLoading;
  const agentLoadingRef = useRef(agentLoading);
  agentLoadingRef.current = agentLoading;
  const schedulerLoadingRef = useRef(schedulerLoading);
  schedulerLoadingRef.current = schedulerLoading;

  // 마지막 조회 조건 기억 (폴링 완료/삭제/재시도 후 동일 필터·페이지 유지)
  const scannerQueryRef = useRef<{ status: 'all' | ScannerGroup; page: number; limit: number }>({
    status: 'all',
    page: 1,
    limit: LIST_PAGE_SIZE,
  });
  const agentQueryRef = useRef<{ status: 'all' | ScannerGroup; page: number; limit: number }>({
    status: 'all',
    page: 1,
    limit: LIST_PAGE_SIZE,
  });
  const schedulerQueryRef = useRef<{ page: number; limit: number }>({
    page: 1,
    limit: LIST_PAGE_SIZE,
  });

  // 실행 중이던 작업(uuid -> github_url) 추적 (다른 페이지/탭에 있어도 완료 토스트 정확히 표시)
  const trackedRunningScannersRef = useRef<Map<string, string>>(new Map());
  const trackedRunningAgentsRef = useRef<Map<string, string>>(new Map());

  const scannerLoadSeqRef = useRef(0);
  const agentLoadSeqRef = useRef(0);
  const schedulerLoadSeqRef = useRef(0);
  const reportCacheRef = useRef<Map<string, NormalizedReport>>(new Map());
  const aiReportCacheRef = useRef<Map<string, NormalizedAiReport>>(new Map());

  const setPendingKey = useCallback((key: string, on: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      pendingRef.current = next;
      return next;
    });
  }, []);

  const triggerScannerReveal = useCallback(() => {
    if (scannerRevealTimerRef.current !== null) {
      window.clearTimeout(scannerRevealTimerRef.current);
      scannerRevealTimerRef.current = null;
    }
    setScannerRevealing(true);
    scannerRevealTimerRef.current = window.setTimeout(() => {
      setScannerRevealing(false);
      scannerRevealTimerRef.current = null;
    }, 340);
  }, []);

  const triggerSchedulerReveal = useCallback(() => {
    if (schedulerRevealTimerRef.current !== null) {
      window.clearTimeout(schedulerRevealTimerRef.current);
      schedulerRevealTimerRef.current = null;
    }
    setSchedulerRevealing(true);
    schedulerRevealTimerRef.current = window.setTimeout(() => {
      setSchedulerRevealing(false);
      schedulerRevealTimerRef.current = null;
    }, 340);
  }, []);

  const triggerAgentReveal = useCallback(() => {
    if (agentRevealTimerRef.current !== null) {
      window.clearTimeout(agentRevealTimerRef.current);
      agentRevealTimerRef.current = null;
    }
    setAgentRevealing(true);
    agentRevealTimerRef.current = window.setTimeout(() => {
      setAgentRevealing(false);
      agentRevealTimerRef.current = null;
    }, 340);
  }, []);

  const loadList = useCallback(
    async (options: LoadScannerListOptions = {}): Promise<ScannerItem[]> => {
      const seq = ++scannerLoadSeqRef.current;
      const status = options.status ?? scannerQueryRef.current.status;
      const page = options.page ?? scannerQueryRef.current.page;
      const limit = options.limit ?? scannerQueryRef.current.limit;
      const showLoading = Boolean(options.showLoading);
      scannerQueryRef.current = { status, page, limit };

      if (showLoading) {
        if (scannerRevealTimerRef.current !== null) {
          window.clearTimeout(scannerRevealTimerRef.current);
          scannerRevealTimerRef.current = null;
        }
        setScannerErrorStatus(null);
        setScannerRevealing(false);
        setScannerLoading(true);
        scannerLoadingRef.current = true;
      }
      try {
        const res = await apiGetScannerList(Boolean(userRef.current), { status, page, limit });
        if (seq !== scannerLoadSeqRef.current) return itemsRef.current;
        const nextItems = Array.isArray(res.data) ? res.data : [];
        const nextPagination = res.pagination ?? {
          page,
          limit,
          total: nextItems.length,
          total_pages: nextItems.length > 0 ? 1 : 0,
          has_next: false,
          has_prev: false,
        };
        const nextCounts: StatusCounts = res.counts ?? {
          all: nextItems.length,
          running: nextItems.filter((i) => parseStatus(i.scanner_status).group === 'running').length,
          completed: nextItems.filter((i) => parseStatus(i.scanner_status).group === 'completed').length,
          failed: nextItems.filter((i) => parseStatus(i.scanner_status).group === 'failed').length,
        };

        // 진행 중인 항목 URL 스냅샷 갱신
        nextItems.forEach((item) => {
          if (parseStatus(item.scanner_status).group === 'running') {
            trackedRunningScannersRef.current.set(item.scanner_uuid, item.github_url || '');
          } else {
            trackedRunningScannersRef.current.delete(item.scanner_uuid);
          }
        });
        if (nextCounts.running === 0) {
          trackedRunningScannersRef.current.clear();
        }

        const wasLoading = scannerLoadingRef.current;
        setScannerErrorStatus(null);
        setItems(nextItems);
        itemsRef.current = nextItems;
        setScannerPagination(nextPagination);
        scannerQueryRef.current = { status, page: nextPagination.page, limit: nextPagination.limit };
        setCounts(nextCounts);
        countsRef.current = nextCounts;
        setScannerLoading(false);
        scannerLoadingRef.current = false;
        setScannerLoaded(true);
        if (wasLoading) triggerScannerReveal();
        return nextItems;
      } catch (err) {
        if (seq !== scannerLoadSeqRef.current) return itemsRef.current;
        const wasLoading = scannerLoadingRef.current;
        const errStatus = err instanceof ApiError ? err.status : 503;
        const statusHeading = getHttpStatusHeading(errStatus);
        if (showLoading || itemsRef.current.length === 0) {
          setScannerErrorStatus(errStatus);
        }
        setScannerLoading(false);
        scannerLoadingRef.current = false;
        setScannerLoaded(true);
        if (wasLoading) triggerScannerReveal();
        if (!statusHeading || (!showLoading && itemsRef.current.length > 0)) {
          showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        }
        return itemsRef.current;
      }
    },
    [showToast, t, triggerScannerReveal]
  );

  const loadSchedulerList = useCallback(
    async (options: LoadSchedulerListOptions = {}) => {
      const seq = ++schedulerLoadSeqRef.current;
      if (!userRef.current) {
        setSchedulers([]);
        schedulersRef.current = [];
        setSchedulerPagination(EMPTY_PAGINATION);
        setSchedulerCounts(EMPTY_SCHEDULER_COUNTS);
        setSchedulerErrorStatus(null);
        setSchedulerLoading(false);
        schedulerLoadingRef.current = false;
        setSchedulerLoaded(false);
        return;
      }

      const page = options.page ?? schedulerQueryRef.current.page;
      const limit = options.limit ?? schedulerQueryRef.current.limit;
      const showLoading = Boolean(options.showLoading);
      schedulerQueryRef.current = { page, limit };

      if (showLoading) {
        if (schedulerRevealTimerRef.current !== null) {
          window.clearTimeout(schedulerRevealTimerRef.current);
          schedulerRevealTimerRef.current = null;
        }
        setSchedulerErrorStatus(null);
        setSchedulerRevealing(false);
        setSchedulerLoading(true);
        schedulerLoadingRef.current = true;
      }
      try {
        const res = await apiGetSchedulerList({ status: 'all', page, limit });
        if (seq !== schedulerLoadSeqRef.current) return;
        const nextList = Array.isArray(res.data) ? res.data : [];
        const nextPagination = res.pagination ?? {
          page,
          limit,
          total: nextList.length,
          total_pages: nextList.length > 0 ? 1 : 0,
          has_next: false,
          has_prev: false,
        };
        const nextCounts: SchedulerCounts = res.counts ?? {
          all: nextList.length,
          active: nextList.filter((s) => Number(s.scheduler_status) === 1).length,
          inactive: nextList.filter((s) => Number(s.scheduler_status) !== 1).length,
        };

        const wasLoading = schedulerLoadingRef.current;
        setSchedulerErrorStatus(null);
        setSchedulers(nextList);
        schedulersRef.current = nextList;
        setSchedulerPagination(nextPagination);
        schedulerQueryRef.current = { page: nextPagination.page, limit: nextPagination.limit };
        setSchedulerCounts(nextCounts);
        setSchedulerLoading(false);
        schedulerLoadingRef.current = false;
        setSchedulerLoaded(true);
        if (wasLoading) triggerSchedulerReveal();
      } catch (err) {
        if (seq !== schedulerLoadSeqRef.current) return;
        const wasLoading = schedulerLoadingRef.current;
        const status = err instanceof ApiError ? err.status : 503;
        const statusHeading = getHttpStatusHeading(status);
        if (showLoading || schedulersRef.current.length === 0) {
          setSchedulerErrorStatus(status);
        }
        setSchedulerLoading(false);
        schedulerLoadingRef.current = false;
        setSchedulerLoaded(true);
        if (wasLoading) triggerSchedulerReveal();
        if (!statusHeading || (!showLoading && schedulersRef.current.length > 0)) {
          showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        }
      }
    },
    [showToast, t, triggerSchedulerReveal]
  );

  const loadAgentList = useCallback(
    async (options: LoadAgentListOptions = {}): Promise<AgentJobItem[]> => {
      const seq = ++agentLoadSeqRef.current;
      if (!userRef.current) {
        setAgentItems([]);
        agentItemsRef.current = [];
        setActiveAiUuids(new Set());
        activeAiUuidsRef.current = new Set();
        setAgentPagination(EMPTY_PAGINATION);
        setAgentCounts(EMPTY_STATUS_COUNTS);
        agentCountsRef.current = EMPTY_STATUS_COUNTS;
        trackedRunningAgentsRef.current.clear();
        setAgentErrorStatus(null);
        setAgentLoading(false);
        agentLoadingRef.current = false;
        setAgentLoaded(false);
        return [];
      }

      const status = options.status ?? agentQueryRef.current.status;
      const page = options.page ?? agentQueryRef.current.page;
      const limit = options.limit ?? agentQueryRef.current.limit;
      const showLoading = Boolean(options.showLoading);
      agentQueryRef.current = { status, page, limit };

      if (showLoading) {
        if (agentRevealTimerRef.current !== null) {
          window.clearTimeout(agentRevealTimerRef.current);
          agentRevealTimerRef.current = null;
        }
        setAgentErrorStatus(null);
        setAgentRevealing(false);
        setAgentLoading(true);
        agentLoadingRef.current = true;
      }
      try {
        const res = await apiGetAgentList({ status, page, limit });
        if (seq !== agentLoadSeqRef.current) return agentItemsRef.current;
        const nextList = Array.isArray(res.data) ? res.data : [];
        const nextPagination = res.pagination ?? {
          page,
          limit,
          total: nextList.length,
          total_pages: nextList.length > 0 ? 1 : 0,
          has_next: false,
          has_prev: false,
        };
        const nextCounts: StatusCounts = res.counts ?? {
          all: nextList.length,
          running: nextList.filter((i) => isActiveAgentPhase(i.agent_phase)).length,
          completed: nextList.filter((i) => i.agent_phase === 'completed').length,
          failed: nextList.filter((i) => i.agent_phase === 'failed').length,
        };

        const nextActiveSet = new Set(activeAiUuidsRef.current);
        nextList.forEach((item) => {
          if (isActiveAgentPhase(item.agent_phase)) {
            nextActiveSet.add(item.scanner_uuid);
            trackedRunningAgentsRef.current.set(item.scanner_uuid, item.github_url || '');
          } else {
            nextActiveSet.delete(item.scanner_uuid);
            trackedRunningAgentsRef.current.delete(item.scanner_uuid);
          }
        });
        if (nextCounts.running === 0) {
          nextActiveSet.clear();
          trackedRunningAgentsRef.current.clear();
        }
        setActiveAiUuids(nextActiveSet);
        activeAiUuidsRef.current = nextActiveSet;

        const wasLoading = agentLoadingRef.current;
        setAgentErrorStatus(null);
        setAgentItems(nextList);
        agentItemsRef.current = nextList;
        setAgentPagination(nextPagination);
        agentQueryRef.current = { status, page: nextPagination.page, limit: nextPagination.limit };
        setAgentCounts(nextCounts);
        agentCountsRef.current = nextCounts;
        setAgentLoading(false);
        agentLoadingRef.current = false;
        setAgentLoaded(true);
        if (wasLoading) triggerAgentReveal();
        return nextList;
      } catch (err) {
        if (seq !== agentLoadSeqRef.current) return agentItemsRef.current;
        const wasLoading = agentLoadingRef.current;
        const errStatus = err instanceof ApiError ? err.status : 503;
        const statusHeading = getHttpStatusHeading(errStatus);
        if (showLoading || agentItemsRef.current.length === 0) {
          setAgentErrorStatus(errStatus);
        }
        setAgentLoading(false);
        agentLoadingRef.current = false;
        setAgentLoaded(true);
        if (wasLoading) triggerAgentReveal();
        if (!statusHeading || (!showLoading && agentItemsRef.current.length > 0)) {
          showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        }
        return agentItemsRef.current;
      }
    },
    [showToast, t, triggerAgentReveal]
  );

  const pollRunningStatuses = useCallback(async () => {
    const hasRunning =
      countsRef.current.running > 0 ||
      trackedRunningScannersRef.current.size > 0 ||
      itemsRef.current.some((i) => parseStatus(i.scanner_status).group === 'running');
    if (!hasRunning) return;

    const authKeyAtStart = userRef.current?.email ?? '__guest__';
    try {
      const res = await apiGetScannerStatus(Boolean(userRef.current));
      if ((userRef.current?.email ?? '__guest__') !== authKeyAtStart) return;

      const activeList = Array.isArray(res.data) ? res.data : [];
      const activeMap = new Map(activeList.map((s) => [s.scanner_uuid, s]));

      let hasStatusUpdate = false;
      const updated = itemsRef.current.map((item) => {
        const active = activeMap.get(item.scanner_uuid);
        if (!active) return item;
        const nextStatus = String(active.scanner_status ?? '');
        const nextCreatedAt = active.created_at ?? item.created_at;
        if (String(item.scanner_status) === nextStatus && item.created_at === nextCreatedAt) {
          return item;
        }
        hasStatusUpdate = true;
        return {
          ...item,
          scanner_status: nextStatus,
          ...(nextCreatedAt !== undefined ? { created_at: nextCreatedAt } : {}),
        };
      });

      if (hasStatusUpdate) {
        setItems(updated);
        itemsRef.current = updated;
      }

      // 추적 중이던 진행 작업 중 완료/실패로 목록에서 빠진 항목 감지
      const prevTracked = new Map(trackedRunningScannersRef.current);
      itemsRef.current.forEach((i) => {
        if (parseStatus(i.scanner_status).group === 'running' && !prevTracked.has(i.scanner_uuid)) {
          prevTracked.set(i.scanner_uuid, i.github_url || '');
        }
      });

      const finishedUuids: Array<{ uuid: string; url: string }> = [];
      prevTracked.forEach((url, uuid) => {
        if (!activeMap.has(uuid)) {
          finishedUuids.push({ uuid, url });
          trackedRunningScannersRef.current.delete(uuid);
        }
      });

      const countChanged = activeList.length !== countsRef.current.running;
      if (finishedUuids.length > 0 || countChanged) {
        // 완료된 항목의 최종 상태를 확인해 토스트 표시 + 현재 페이지 새로고침
        await loadList({ showLoading: false });
        if ((userRef.current?.email ?? '__guest__') !== authKeyAtStart) return;

        if (finishedUuids.length > 0) {
          // 현재 보고 있는 탭에 최종 항목이 없을 수 있으므로 완료/실패 여부 조회
          let lookupMap = new Map(itemsRef.current.map((i) => [i.scanner_uuid, i]));
          const missing = finishedUuids.some(({ uuid }) => !lookupMap.has(uuid));
          if (missing) {
            try {
              const recentRes = await apiGetScannerList(Boolean(userRef.current), {
                status: 'all',
                page: 1,
                limit: 30,
              });
              if ((userRef.current?.email ?? '__guest__') !== authKeyAtStart) return;
              if (Array.isArray(recentRes.data)) {
                lookupMap = new Map(recentRes.data.map((i) => [i.scanner_uuid, i]));
              }
            } catch {
              // ignore toast lookup error
            }
          }

          finishedUuids.forEach(({ uuid, url }) => {
            const finalItem = lookupMap.get(uuid);
            if (!finalItem) return;
            const nextGroup = parseStatus(finalItem.scanner_status).group;
            if (nextGroup === 'completed') {
              showToast(t('toast.scanCompleted', { url: finalItem.github_url || url }));
            } else if (nextGroup === 'failed') {
              showToast(t('toast.scanFailed', { url: finalItem.github_url || url }));
            }
          });
        }
      }
    } catch {
      // silent poll failure
    }
  }, [loadList, showToast, t]);

  const pollRunningAgentStatuses = useCallback(async () => {
    if (!userRef.current) return;
    const hasRunning =
      agentCountsRef.current.running > 0 ||
      trackedRunningAgentsRef.current.size > 0 ||
      activeAiUuidsRef.current.size > 0;
    if (!hasRunning) return;

    const authKeyAtStart = userRef.current.email;
    try {
      const res = await apiGetAgentStatus();
      if (userRef.current?.email !== authKeyAtStart) return;

      const activeList = Array.isArray(res.data) ? res.data : [];
      const activeMap = new Map(activeList.map((entry) => [entry.scanner_uuid, entry]));

      // activeAiUuids 동기화
      const nextActiveUuids = new Set(activeList.map((entry) => entry.scanner_uuid));
      activeList.forEach((entry) => {
        trackedRunningAgentsRef.current.set(entry.scanner_uuid, entry.github_url || '');
      });
      if (
        nextActiveUuids.size !== activeAiUuidsRef.current.size ||
        [...nextActiveUuids].some((id) => !activeAiUuidsRef.current.has(id))
      ) {
        setActiveAiUuids(nextActiveUuids);
        activeAiUuidsRef.current = nextActiveUuids;
      }

      let hasUpdate = false;
      const updated = agentItemsRef.current.map((item) => {
        const active = activeMap.get(item.scanner_uuid);
        if (!active) return item;
        if (
          item.agent_phase === active.agent_phase &&
          Number(item.processed_vulns) === Number(active.processed_vulns) &&
          Number(item.total_vulns) === Number(active.total_vulns) &&
          (item.current_vuln_id ?? null) === (active.current_vuln_id ?? null) &&
          Number(item.percent) === Number(active.percent)
        ) {
          return item;
        }
        hasUpdate = true;
        return {
          ...item,
          agent_phase: active.agent_phase,
          processed_vulns: Number(active.processed_vulns ?? 0),
          total_vulns: Number(active.total_vulns ?? 0),
          current_vuln_id: active.current_vuln_id ?? null,
          percent: Number(active.percent ?? 0),
        };
      });

      if (hasUpdate) {
        setAgentItems(updated);
        agentItemsRef.current = updated;
      }

      const finishedUuids: Array<{ uuid: string; url: string }> = [];
      trackedRunningAgentsRef.current.forEach((url, uuid) => {
        if (!activeMap.has(uuid)) {
          finishedUuids.push({ uuid, url });
          trackedRunningAgentsRef.current.delete(uuid);
        }
      });

      const countChanged = activeList.length !== agentCountsRef.current.running;
      if (finishedUuids.length > 0 || countChanged) {
        await loadAgentList({ showLoading: false });
        if (userRef.current?.email !== authKeyAtStart) return;

        if (finishedUuids.length > 0) {
          let lookupMap = new Map(agentItemsRef.current.map((item) => [item.scanner_uuid, item]));
          const missing = finishedUuids.some(({ uuid }) => !lookupMap.has(uuid));
          if (missing) {
            try {
              const recentRes = await apiGetAgentList({ status: 'all', page: 1, limit: 30 });
              if (userRef.current?.email !== authKeyAtStart) return;
              if (Array.isArray(recentRes.data)) {
                lookupMap = new Map(recentRes.data.map((i) => [i.scanner_uuid, i]));
              }
            } catch {
              // ignore toast lookup error
            }
          }

          finishedUuids.forEach(({ uuid, url }) => {
            const finalItem = lookupMap.get(uuid);
            if (!finalItem) return;
            if (finalItem.agent_phase === 'completed') {
              aiReportCacheRef.current.delete(finalItem.scanner_uuid);
              showToast(t('toast.aiVerifyCompleted', { url: finalItem.github_url || url }));
            } else if (finalItem.agent_phase === 'failed') {
              showToast(t('toast.aiVerifyFailed', { url: finalItem.github_url || url }));
            }
          });
        }
      }
    } catch {
      // silent poll failure
    }
  }, [loadAgentList, showToast, t]);

  const prevAuthKeyRef = useRef<string | null>(null);
  const authKey = user?.email ?? '__guest__';

  // 로그인/로그아웃 전환 시 예약·AI 목록 초기화 및 계정/게스트별 진단 목록 재조회
  useEffect(() => {
    if (!user) {
      schedulerLoadSeqRef.current += 1;
      setSchedulers([]);
      schedulersRef.current = [];
      setSchedulerPagination(EMPTY_PAGINATION);
      setSchedulerCounts(EMPTY_SCHEDULER_COUNTS);
      setSchedulerErrorStatus(null);
      setSchedulerLoading(false);
      schedulerLoadingRef.current = false;
      setSchedulerLoaded(false);

      agentLoadSeqRef.current += 1;
      setAgentItems([]);
      agentItemsRef.current = [];
      setActiveAiUuids(new Set());
      activeAiUuidsRef.current = new Set();
      setAgentPagination(EMPTY_PAGINATION);
      setAgentCounts(EMPTY_STATUS_COUNTS);
      agentCountsRef.current = EMPTY_STATUS_COUNTS;
      trackedRunningAgentsRef.current.clear();
      aiReportCacheRef.current.clear();
      setAgentErrorStatus(null);
      setAgentLoading(false);
      agentLoadingRef.current = false;
      setAgentLoaded(false);
    }

    if (prevAuthKeyRef.current === null) {
      prevAuthKeyRef.current = authKey;
      if (user) {
        void loadAgentList({ status: 'all', page: 1, showLoading: false });
      }
      return;
    }
    if (prevAuthKeyRef.current !== authKey) {
      prevAuthKeyRef.current = authKey;
      reportCacheRef.current.clear();
      aiReportCacheRef.current.clear();
      trackedRunningScannersRef.current.clear();
      trackedRunningAgentsRef.current.clear();
      setItems([]);
      itemsRef.current = [];
      setScannerPagination(EMPTY_PAGINATION);
      setCounts(EMPTY_STATUS_COUNTS);
      countsRef.current = EMPTY_STATUS_COUNTS;
      setAgentItems([]);
      agentItemsRef.current = [];
      setActiveAiUuids(new Set());
      activeAiUuidsRef.current = new Set();
      setAgentPagination(EMPTY_PAGINATION);
      setAgentCounts(EMPTY_STATUS_COUNTS);
      agentCountsRef.current = EMPTY_STATUS_COUNTS;
      setAgentErrorStatus(null);
      setAgentLoaded(false);
      setScannerErrorStatus(null);
      setScannerLoaded(false);
      void loadList({ status: 'all', page: 1, showLoading: true });
      if (user) {
        void loadAgentList({ status: 'all', page: 1, showLoading: false });
      }
    }
  }, [authKey, loadAgentList, loadList, user]);

  // 초기 목록 조회 + 500ms 실행 중 상태 폴링 + 매 정시+10초 예약 실행 자동 확인
  useEffect(() => {
    void loadList({ status: 'all', page: 1, showLoading: false });

    let cancelled = false;
    let pollTimer: number | null = null;
    let hourlyTimer: number | null = null;
    let lastRefreshedHour: string | null = null;

    const pollTick = async () => {
      try {
        await Promise.all([pollRunningStatuses(), pollRunningAgentStatuses()]);
      } finally {
        if (!cancelled) {
          pollTimer = window.setTimeout(pollTick, POLL_INTERVAL_MS);
        }
      }
    };
    pollTimer = window.setTimeout(pollTick, POLL_INTERVAL_MS);

    const scheduleHourly = () => {
      const delay = getMsUntilNextHourlyRefresh();
      hourlyTimer = window.setTimeout(async () => {
        if (cancelled) return;
        const hourKey = getHourKey();
        if (lastRefreshedHour !== hourKey) {
          lastRefreshedHour = hourKey;
          const prevTracked = new Set(trackedRunningScannersRef.current.keys());
          const latest = await loadList({ showLoading: false });
          const addedRunning = latest.filter(
            (i) => !prevTracked.has(i.scanner_uuid) && parseStatus(i.scanner_status).group === 'running'
          );
          addedRunning.forEach((item) => {
            showToast(t('toast.scheduledScanStarted', { url: item.github_url }));
          });
        }
        if (!cancelled) scheduleHourly();
      }, delay);
    };
    scheduleHourly();

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (hourlyTimer !== null) window.clearTimeout(hourlyTimer);
      if (scannerRevealTimerRef.current !== null) window.clearTimeout(scannerRevealTimerRef.current);
      if (agentRevealTimerRef.current !== null) window.clearTimeout(agentRevealTimerRef.current);
      if (schedulerRevealTimerRef.current !== null) window.clearTimeout(schedulerRevealTimerRef.current);
    };
  }, [loadList, pollRunningAgentStatuses, pollRunningStatuses, showToast, t]);

  const createScannerFromUrl = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      if (!rawUrl || !rawUrl.trim()) return false;
      try {
        const res = await apiPostScanner(rawUrl, Boolean(userRef.current));
        if (res.scanner_uuid) {
          trackedRunningScannersRef.current.set(res.scanner_uuid, normalizeGithubUrl(rawUrl));
        }
        setCounts((prev) => {
          const next = { ...prev, all: prev.all + 1, running: prev.running + 1 };
          countsRef.current = next;
          return next;
        });
        showToast(t('toast.scanCreated', { url: rawUrl.trim() }));
        return true;
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        return false;
      }
    },
    [showToast, t]
  );

  const downloadPdf = useCallback(
    async (uuid: string) => {
      if (!userRef.current) return;
      const key = `pdf:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        const res = await apiGetScannerReportPdf(uuid);
        if (res.download_url) {
          const a = document.createElement('a');
          a.href = res.download_url;
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
  );

  const downloadAiPdf = useCallback(
    async (uuid: string) => {
      if (!userRef.current) return;
      const key = `ai-pdf:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        const res = await apiGetAgentReportPdf(uuid);
        if (res.download_url) {
          const a = document.createElement('a');
          a.href = res.download_url;
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
  );

  const retryScanner = useCallback(
    async (uuid: string) => {
      const key = `retry:${uuid}`;
      if (pendingRef.current.has(key)) return;
      const target = itemsRef.current.find((i) => i.scanner_uuid === uuid);
      if (!target || !target.github_url) return;

      setPendingKey(key, true);
      try {
        const isAuthenticated = Boolean(userRef.current);
        const created = await apiPostScanner(target.github_url, isAuthenticated);
        if (created.scanner_uuid) {
          trackedRunningScannersRef.current.set(created.scanner_uuid, target.github_url);
        }
        await apiDeleteScanner(uuid, isAuthenticated);
        showToast(t('toast.scanRetried', { url: target.github_url }));
        await loadList({ showLoading: false });
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadList, setPendingKey, showToast, t]
  );

  const removeScanner = useCallback(
    async (uuid: string) => {
      const key = `delete:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        await apiDeleteScanner(uuid, Boolean(userRef.current));
        const removed = itemsRef.current.find((i) => i.scanner_uuid === uuid);
        reportCacheRef.current.delete(uuid);
        aiReportCacheRef.current.delete(uuid);
        const removedUrl = removed?.github_url || '';
        const isFailed = Boolean(removed && parseStatus(removed.scanner_status).group === 'failed');
        const message = isFailed
          ? t('toast.failedScannerDeleted', { url: removedUrl })
          : t('toast.reportDeleted', { url: removedUrl });
        showToast(message.trim());
        await loadList({ showLoading: false });
        if (userRef.current) {
          void loadAgentList({ showLoading: false });
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadAgentList, loadList, setPendingKey, showToast, t]
  );

  const saveScheduler = useCallback(
    async ({
      editingUuid,
      githubUrl,
      schedulerDay,
      schedulerTime,
    }: {
      editingUuid: string | null;
      githubUrl: string;
      schedulerDay: number;
      schedulerTime: number;
    }): Promise<boolean> => {
      try {
        if (editingUuid) {
          await apiPatchScheduler(editingUuid, {
            githubUrl,
            schedulerDay,
            schedulerTime,
          });
          showToast(t('toast.schedulerUpdated'));
        } else {
          await apiPostScheduler({
            githubUrl,
            schedulerDay,
            schedulerTime,
          });
          showToast(t('toast.schedulerCreated', { url: normalizeGithubUrl(githubUrl) }));
        }
        await loadSchedulerList({ showLoading: false });
        return true;
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        return false;
      }
    },
    [loadSchedulerList, showToast, t]
  );

  const toggleSchedulerStatus = useCallback(
    async (uuid: string, nextChecked: boolean) => {
      const key = `sched-toggle:${uuid}`;
      if (pendingRef.current.has(key)) return;
      const target = schedulersRef.current.find((i) => i.scheduler_uuid === uuid);
      if (!target) return;

      const prevStatus = Number(target.scheduler_status);
      const nextStatus = nextChecked ? 1 : 0;

      setSchedulers((prev) => {
        const next = prev.map((i) =>
          i.scheduler_uuid === uuid ? { ...i, scheduler_status: nextStatus } : i
        );
        schedulersRef.current = next;
        return next;
      });
      setPendingKey(key, true);

      try {
        await apiPatchScheduler(uuid, { schedulerStatus: nextStatus });
        const msgKey = nextStatus === 1 ? 'toast.schedulerEnabled' : 'toast.schedulerDisabled';
        showToast(t(msgKey, { url: target.github_url || '' }).trim());
      } catch (err) {
        setSchedulers((prev) => {
          const next = prev.map((i) =>
            i.scheduler_uuid === uuid ? { ...i, scheduler_status: prevStatus } : i
          );
          schedulersRef.current = next;
          return next;
        });
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
  );

  const runSchedulerNow = useCallback(
    async (uuid: string) => {
      const key = `sched-run:${uuid}`;
      if (pendingRef.current.has(key)) return;
      const target = schedulersRef.current.find((i) => i.scheduler_uuid === uuid);
      if (!target || !target.github_url) return;

      setPendingKey(key, true);
      try {
        const created = await apiPostScanner(target.github_url, Boolean(userRef.current));
        if (created.scanner_uuid) {
          trackedRunningScannersRef.current.set(created.scanner_uuid, target.github_url);
        }
        showToast(t('toast.scanCreated', { url: target.github_url }));
        await loadList({ showLoading: false });
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadList, setPendingKey, showToast, t]
  );

  const removeScheduler = useCallback(
    async (uuid: string) => {
      const key = `sched-del:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        await apiDeleteScheduler(uuid);
        const removed = schedulersRef.current.find((i) => i.scheduler_uuid === uuid);
        showToast(t('toast.schedulerDeleted', { url: removed?.github_url || '' }).trim());
        await loadSchedulerList({ showLoading: false });
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadSchedulerList, setPendingKey, showToast, t]
  );

  const getCachedReport = useCallback((uuid: string) => {
    return reportCacheRef.current.get(uuid);
  }, []);

  const fetchReport = useCallback(async (uuid: string, forceReload = false): Promise<NormalizedReport> => {
    if (!forceReload) {
      const cached = reportCacheRef.current.get(uuid);
      if (cached) return cached;
    }
    const res = await apiGetScannerReport(uuid, Boolean(userRef.current));
    const normalized = normalizeReportPayload(res.data, uuid, itemsRef.current);
    reportCacheRef.current.set(uuid, normalized);
    return normalized;
  }, []);

  const getCachedAiReport = useCallback((uuid: string) => {
    return aiReportCacheRef.current.get(uuid);
  }, []);

  const fetchAiReport = useCallback(
    async (uuid: string, forceReload = false): Promise<NormalizedAiReport> => {
      if (!forceReload) {
        const cached = aiReportCacheRef.current.get(uuid);
        if (cached) return cached;
      }
      const res = await apiGetAgentReport(uuid);
      const aiReport = normalizeAiReportPayload(res.data, uuid, itemsRef.current);
      aiReportCacheRef.current.set(uuid, aiReport);
      return aiReport;
    },
    []
  );

  const enqueueAiVerification = useCallback(
    async (uuid: string, githubUrl: string): Promise<boolean> => {
      if (!userRef.current || !uuid) return false;
      const key = `ai-start:${uuid}`;
      if (pendingRef.current.has(key)) return false;

      if (activeAiUuidsRef.current.has(uuid)) {
        showToast(t('toast.aiVerifyAlreadyQueued', { url: githubUrl }));
        return false;
      }

      setPendingKey(key, true);
      try {
        await apiPostAgent(uuid);
        trackedRunningAgentsRef.current.set(uuid, githubUrl);
        const nextActive = new Set(activeAiUuidsRef.current);
        nextActive.add(uuid);
        setActiveAiUuids(nextActive);
        activeAiUuidsRef.current = nextActive;
        aiReportCacheRef.current.delete(uuid);
        showToast(t('toast.aiVerifyStarted', { url: githubUrl }));
        await loadAgentList({ showLoading: false });
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          showToast(t('toast.aiVerifyAlreadyQueued', { url: githubUrl }));
          void loadAgentList({ showLoading: false });
        } else {
          showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        }
        return false;
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadAgentList, setPendingKey, showToast, t]
  );

  const removeAiReport = useCallback(
    async (uuid: string) => {
      const key = `ai-delete:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        await apiDeleteAgent(uuid);
        const target = agentItemsRef.current.find((entry) => entry.scanner_uuid === uuid);
        aiReportCacheRef.current.delete(uuid);
        if (target) showToast(t('toast.aiReportDeleted', { url: target.github_url }));
        await loadAgentList({ showLoading: false });
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadAgentList, setPendingKey, showToast, t]
  );

  const removeAiFailed = useCallback(
    async (uuid: string) => {
      const key = `ai-delete:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        await apiDeleteAgent(uuid);
        const target = agentItemsRef.current.find((entry) => entry.scanner_uuid === uuid);
        if (target) showToast(t('toast.aiFailedDeleted', { url: target.github_url }));
        await loadAgentList({ showLoading: false });
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadAgentList, setPendingKey, showToast, t]
  );

  const retryAiFailed = useCallback(
    async (uuid: string) => {
      const target = agentItemsRef.current.find((entry) => entry.scanner_uuid === uuid);
      if (!target) return;
      await enqueueAiVerification(target.scanner_uuid, target.github_url);
    },
    [enqueueAiVerification]
  );

  const aiVerifyingItems = useMemo<AiVerificationQueueItem[]>(
    () =>
      agentItems
        .filter((item): item is AgentJobItem & { agent_phase: AiVerifyPhase } =>
          isActiveAgentPhase(item.agent_phase)
        )
        .sort((a, b) => Number(a.created_at ?? 0) - Number(b.created_at ?? 0))
        .map((item) => ({
          scanner_uuid: item.scanner_uuid,
          github_url: item.github_url,
          phase: item.agent_phase,
          processedVulns: Number(item.processed_vulns ?? 0),
          totalVulns: Number(item.total_vulns ?? 0),
          currentVulnId: item.current_vuln_id ?? null,
          percent: Number(item.percent ?? 0),
          created_at: Number(item.created_at ?? 0),
        })),
    [agentItems]
  );

  const aiCompletedItems = useMemo<AiVerifiedReportItem[]>(
    () =>
      agentItems
        .filter((item) => item.agent_phase === 'completed')
        .sort(
          (a, b) =>
            Number(b.completed_at ?? b.created_at ?? 0) -
            Number(a.completed_at ?? a.created_at ?? 0)
        )
        .map((item) => ({
          scanner_uuid: item.scanner_uuid,
          github_url: item.github_url,
          totalVulns: Number(item.total_vulns ?? 0),
          completed_at: item.completed_at ?? item.created_at ?? null,
        })),
    [agentItems]
  );

  const aiFailedItems = useMemo<AiFailedItem[]>(
    () =>
      agentItems
        .filter((item) => item.agent_phase === 'failed')
        .sort((a, b) => Number(b.created_at ?? 0) - Number(a.created_at ?? 0))
        .map((item) => ({
          scanner_uuid: item.scanner_uuid,
          github_url: item.github_url,
          errorMessage: item.error_message || t('toast.aiVerifyFailed', { url: '' }).trim(),
          processedVulns: Number(item.processed_vulns ?? 0),
          totalVulns: Number(item.total_vulns ?? 0),
          percent: Number(item.percent ?? 0),
          created_at: item.created_at ?? null,
        })),
    [agentItems, t]
  );

  const value = useMemo<AppDataContextValue>(
    () => ({
      items,
      scannerPagination,
      aiVerifyingItems,
      aiCompletedItems,
      aiFailedItems,
      activeAiUuids,
      agentPagination,
      schedulers,
      schedulerPagination,
      scannerLoading,
      scannerLoaded,
      scannerRevealing,
      scannerErrorStatus,
      agentLoading,
      agentLoaded,
      agentRevealing,
      agentErrorStatus,
      schedulerLoading,
      schedulerLoaded,
      schedulerRevealing,
      schedulerErrorStatus,
      pending,
      counts,
      agentCounts,
      schedulerCounts,
      loadList,
      loadAgentList,
      loadSchedulerList,
      createScannerFromUrl,
      downloadPdf,
      downloadAiPdf,
      retryScanner,
      removeScanner,
      enqueueAiVerification,
      removeAiReport,
      retryAiFailed,
      removeAiFailed,
      saveScheduler,
      toggleSchedulerStatus,
      runSchedulerNow,
      removeScheduler,
      getCachedReport,
      fetchReport,
      getCachedAiReport,
      fetchAiReport,
    }),
    [
      items,
      scannerPagination,
      aiVerifyingItems,
      aiCompletedItems,
      aiFailedItems,
      activeAiUuids,
      agentPagination,
      schedulers,
      schedulerPagination,
      scannerLoading,
      scannerLoaded,
      scannerRevealing,
      scannerErrorStatus,
      agentLoading,
      agentLoaded,
      agentRevealing,
      agentErrorStatus,
      schedulerLoading,
      schedulerLoaded,
      schedulerRevealing,
      schedulerErrorStatus,
      pending,
      counts,
      agentCounts,
      schedulerCounts,
      loadList,
      loadAgentList,
      loadSchedulerList,
      createScannerFromUrl,
      downloadPdf,
      downloadAiPdf,
      retryScanner,
      removeScanner,
      enqueueAiVerification,
      removeAiReport,
      retryAiFailed,
      removeAiFailed,
      saveScheduler,
      toggleSchedulerStatus,
      runSchedulerNow,
      removeScheduler,
      getCachedReport,
      fetchReport,
      getCachedAiReport,
      fetchAiReport,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
