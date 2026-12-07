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
  apiDeleteSandbox,
  apiDeleteScheduler,
  apiGetAgentList,
  apiGetAgentReport,
  apiGetAgentStatus,
  apiGetReport,
  apiGetReportPdf,
  apiGetSandboxList,
  apiGetSandboxStatus,
  apiGetSchedulerList,
  apiPatchScheduler,
  apiPostAgent,
  apiPostSandbox,
  apiPostScheduler,
} from '../api/autosca';
import { HOURLY_REFRESH_SECOND, POLL_INTERVAL_MS } from '../constants/api';
import type {
  AgentJobItem,
  AgentPhase,
  AiFailedItem,
  AiVerificationQueueItem,
  AiVerifiedReportItem,
  AiVerifyPhase,
  NormalizedAiReport,
  NormalizedReport,
  SandboxItem,
  SchedulerItem,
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

interface AppDataContextValue {
  items: SandboxItem[];
  aiVerifyingItems: AiVerificationQueueItem[];
  aiCompletedItems: AiVerifiedReportItem[];
  aiFailedItems: AiFailedItem[];
  schedulers: SchedulerItem[];
  sandboxLoading: boolean;
  sandboxLoaded: boolean;
  sandboxRevealing: boolean;
  sandboxErrorStatus: number | null;
  agentLoading: boolean;
  agentLoaded: boolean;
  agentRevealing: boolean;
  agentErrorStatus: number | null;
  schedulerLoading: boolean;
  schedulerLoaded: boolean;
  schedulerRevealing: boolean;
  schedulerErrorStatus: number | null;
  pending: Set<string>;
  counts: { running: number; completed: number; failed: number };
  loadList: (showLoading?: boolean) => Promise<SandboxItem[]>;
  loadAgentList: (showLoading?: boolean) => Promise<AgentJobItem[]>;
  loadSchedulerList: (showLoading?: boolean) => Promise<void>;
  createSandboxFromUrl: (rawUrl: string) => Promise<boolean>;
  downloadPdf: (uuid: string) => Promise<void>;
  retrySandbox: (uuid: string) => Promise<void>;
  removeSandbox: (uuid: string) => Promise<void>;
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

  const [items, setItems] = useState<SandboxItem[]>([]);
  const [agentItems, setAgentItems] = useState<AgentJobItem[]>([]);
  const [schedulers, setSchedulers] = useState<SchedulerItem[]>([]);
  const [sandboxLoading, setSandboxLoading] = useState(true);
  const [sandboxLoaded, setSandboxLoaded] = useState(false);
  const [sandboxRevealing, setSandboxRevealing] = useState(false);
  const [sandboxErrorStatus, setSandboxErrorStatus] = useState<number | null>(null);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentLoaded, setAgentLoaded] = useState(false);
  const [agentRevealing, setAgentRevealing] = useState(false);
  const [agentErrorStatus, setAgentErrorStatus] = useState<number | null>(null);
  const [schedulerLoading, setSchedulerLoading] = useState(false);
  const [schedulerLoaded, setSchedulerLoaded] = useState(false);
  const [schedulerRevealing, setSchedulerRevealing] = useState(false);
  const [schedulerErrorStatus, setSchedulerErrorStatus] = useState<number | null>(null);
  const [pending, setPending] = useState<Set<string>>(() => new Set());

  const sandboxRevealTimerRef = useRef<number | null>(null);
  const agentRevealTimerRef = useRef<number | null>(null);
  const schedulerRevealTimerRef = useRef<number | null>(null);

  const itemsRef = useRef<SandboxItem[]>(items);
  itemsRef.current = items;
  const agentItemsRef = useRef<AgentJobItem[]>(agentItems);
  agentItemsRef.current = agentItems;
  const schedulersRef = useRef<SchedulerItem[]>(schedulers);
  schedulersRef.current = schedulers;
  const pendingRef = useRef<Set<string>>(pending);
  pendingRef.current = pending;

  const sandboxLoadingRef = useRef(sandboxLoading);
  sandboxLoadingRef.current = sandboxLoading;
  const agentLoadingRef = useRef(agentLoading);
  agentLoadingRef.current = agentLoading;
  const schedulerLoadingRef = useRef(schedulerLoading);
  schedulerLoadingRef.current = schedulerLoading;

  const sandboxLoadSeqRef = useRef(0);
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

  const triggerSandboxReveal = useCallback(() => {
    if (sandboxRevealTimerRef.current !== null) {
      window.clearTimeout(sandboxRevealTimerRef.current);
      sandboxRevealTimerRef.current = null;
    }
    setSandboxRevealing(true);
    sandboxRevealTimerRef.current = window.setTimeout(() => {
      setSandboxRevealing(false);
      sandboxRevealTimerRef.current = null;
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
    async (showLoading = false): Promise<SandboxItem[]> => {
      const seq = ++sandboxLoadSeqRef.current;
      if (showLoading) {
        if (sandboxRevealTimerRef.current !== null) {
          window.clearTimeout(sandboxRevealTimerRef.current);
          sandboxRevealTimerRef.current = null;
        }
        setSandboxErrorStatus(null);
        setSandboxRevealing(false);
        setSandboxLoading(true);
        sandboxLoadingRef.current = true;
      }
      try {
        const res = await apiGetSandboxList(Boolean(userRef.current));
        if (seq !== sandboxLoadSeqRef.current) return itemsRef.current;
        const nextItems = Array.isArray(res.data) ? res.data : [];
        const wasLoading = sandboxLoadingRef.current;
        setSandboxErrorStatus(null);
        setItems(nextItems);
        itemsRef.current = nextItems;
        setSandboxLoading(false);
        sandboxLoadingRef.current = false;
        setSandboxLoaded(true);
        if (wasLoading) triggerSandboxReveal();
        return nextItems;
      } catch (err) {
        if (seq !== sandboxLoadSeqRef.current) return itemsRef.current;
        const wasLoading = sandboxLoadingRef.current;
        const status = err instanceof ApiError ? err.status : 503;
        const statusHeading = getHttpStatusHeading(status);
        if (showLoading || itemsRef.current.length === 0) {
          setSandboxErrorStatus(status);
        }
        setSandboxLoading(false);
        sandboxLoadingRef.current = false;
        setSandboxLoaded(true);
        if (wasLoading) triggerSandboxReveal();
        if (!statusHeading || (!showLoading && itemsRef.current.length > 0)) {
          showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
        }
        return itemsRef.current;
      }
    },
    [showToast, t, triggerSandboxReveal]
  );

  const loadSchedulerList = useCallback(
    async (showLoading = false) => {
      const seq = ++schedulerLoadSeqRef.current;
      if (!userRef.current) {
        setSchedulers([]);
        schedulersRef.current = [];
        setSchedulerErrorStatus(null);
        setSchedulerLoading(false);
        schedulerLoadingRef.current = false;
        setSchedulerLoaded(false);
        return;
      }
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
        const res = await apiGetSchedulerList();
        if (seq !== schedulerLoadSeqRef.current) return;
        const nextList = Array.isArray(res.data) ? res.data : [];
        const wasLoading = schedulerLoadingRef.current;
        setSchedulerErrorStatus(null);
        setSchedulers(nextList);
        schedulersRef.current = nextList;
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

  const pollRunningStatuses = useCallback(async () => {
    const runningSnapshot = itemsRef.current.filter((i) => {
      const n = Number(i.sandbox_status);
      return !Number.isNaN(n) && n >= 0 && n < 7;
    });
    if (runningSnapshot.length === 0) return;

    const authKeyAtStart = userRef.current?.email ?? '__guest__';
    try {
      const res = await apiGetSandboxStatus(Boolean(userRef.current));
      if ((userRef.current?.email ?? '__guest__') !== authKeyAtStart) return;

      const activeList = Array.isArray(res.data) ? res.data : [];
      const activeMap = new Map(activeList.map((s) => [s.sandbox_uuid, s]));

      let hasStatusUpdate = false;
      const updated = itemsRef.current.map((item) => {
        const active = activeMap.get(item.sandbox_uuid);
        if (!active) return item;
        const nextStatus = String(active.sandbox_status ?? '');
        const nextCreatedAt = active.created_at ?? item.created_at;
        if (String(item.sandbox_status) === nextStatus && item.created_at === nextCreatedAt) {
          return item;
        }
        hasStatusUpdate = true;
        return {
          ...item,
          sandbox_status: nextStatus,
          ...(nextCreatedAt !== undefined ? { created_at: nextCreatedAt } : {}),
        };
      });

      if (hasStatusUpdate) {
        setItems(updated);
        itemsRef.current = updated;
      }

      const finishedCandidates = runningSnapshot.filter((item) => !activeMap.has(item.sandbox_uuid));
      const existingUuids = new Set(itemsRef.current.map((i) => i.sandbox_uuid));
      const hasNewRunning = activeList.some((s) => !existingUuids.has(s.sandbox_uuid));

      if (finishedCandidates.length > 0 || hasNewRunning) {
        const latest = await loadList(false);
        if ((userRef.current?.email ?? '__guest__') !== authKeyAtStart) return;
        const latestMap = new Map(latest.map((i) => [i.sandbox_uuid, i]));
        finishedCandidates.forEach((prevItem) => {
          const finalItem = latestMap.get(prevItem.sandbox_uuid);
          if (!finalItem) return;
          const nextGroup = parseStatus(finalItem.sandbox_status).group;
          if (nextGroup === 'completed') {
            showToast(t('toast.scanCompleted', { url: finalItem.github_url || prevItem.github_url }));
          } else if (nextGroup === 'failed') {
            showToast(t('toast.scanFailed', { url: finalItem.github_url || prevItem.github_url }));
          }
        });
      }
    } catch {
      // silent poll failure
    }
  }, [loadList, showToast, t]);

  const loadAgentList = useCallback(
    async (showLoading = false): Promise<AgentJobItem[]> => {
      const seq = ++agentLoadSeqRef.current;
      if (!userRef.current) {
        setAgentItems([]);
        agentItemsRef.current = [];
        setAgentErrorStatus(null);
        setAgentLoading(false);
        agentLoadingRef.current = false;
        setAgentLoaded(false);
        return [];
      }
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
        const res = await apiGetAgentList();
        if (seq !== agentLoadSeqRef.current) return agentItemsRef.current;
        const nextList = Array.isArray(res.data) ? res.data : [];
        const wasLoading = agentLoadingRef.current;
        setAgentErrorStatus(null);
        setAgentItems(nextList);
        agentItemsRef.current = nextList;
        setAgentLoading(false);
        agentLoadingRef.current = false;
        setAgentLoaded(true);
        if (wasLoading) triggerAgentReveal();
        return nextList;
      } catch (err) {
        if (seq !== agentLoadSeqRef.current) return agentItemsRef.current;
        const wasLoading = agentLoadingRef.current;
        const status = err instanceof ApiError ? err.status : 503;
        const statusHeading = getHttpStatusHeading(status);
        if (showLoading || agentItemsRef.current.length === 0) {
          setAgentErrorStatus(status);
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

  const pollRunningAgentStatuses = useCallback(async () => {
    if (!userRef.current) return;
    const runningSnapshot = agentItemsRef.current.filter((item) => isActiveAgentPhase(item.agent_phase));
    if (runningSnapshot.length === 0) return;

    const authKeyAtStart = userRef.current.email;
    try {
      const res = await apiGetAgentStatus();
      if (userRef.current?.email !== authKeyAtStart) return;

      const activeList = Array.isArray(res.data) ? res.data : [];
      const activeMap = new Map(activeList.map((entry) => [entry.sandbox_uuid, entry]));

      let hasUpdate = false;
      const updated = agentItemsRef.current.map((item) => {
        const active = activeMap.get(item.sandbox_uuid);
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

      const finishedCandidates = runningSnapshot.filter((item) => !activeMap.has(item.sandbox_uuid));
      if (finishedCandidates.length > 0) {
        const latest = await loadAgentList(false);
        const latestMap = new Map(latest.map((item) => [item.sandbox_uuid, item]));
        finishedCandidates.forEach((prevItem) => {
          const finalItem = latestMap.get(prevItem.sandbox_uuid);
          if (!finalItem) return;
          if (finalItem.agent_phase === 'completed') {
            aiReportCacheRef.current.delete(finalItem.sandbox_uuid);
            showToast(t('toast.aiVerifyCompleted', { url: finalItem.github_url || prevItem.github_url }));
          } else if (finalItem.agent_phase === 'failed') {
            showToast(t('toast.aiVerifyFailed', { url: finalItem.github_url || prevItem.github_url }));
          }
        });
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
      setSchedulerErrorStatus(null);
      setSchedulerLoading(false);
      schedulerLoadingRef.current = false;
      setSchedulerLoaded(false);

      agentLoadSeqRef.current += 1;
      setAgentItems([]);
      agentItemsRef.current = [];
      aiReportCacheRef.current.clear();
      setAgentErrorStatus(null);
      setAgentLoading(false);
      agentLoadingRef.current = false;
      setAgentLoaded(false);
    }

    if (prevAuthKeyRef.current === null) {
      prevAuthKeyRef.current = authKey;
      if (user) {
        void loadAgentList(false);
      }
      return;
    }
    if (prevAuthKeyRef.current !== authKey) {
      prevAuthKeyRef.current = authKey;
      reportCacheRef.current.clear();
      aiReportCacheRef.current.clear();
      setItems([]);
      itemsRef.current = [];
      setAgentItems([]);
      agentItemsRef.current = [];
      setAgentErrorStatus(null);
      setAgentLoaded(false);
      setSandboxErrorStatus(null);
      setSandboxLoaded(false);
      void loadList(true);
      if (user) {
        void loadAgentList(false);
      }
    }
  }, [authKey, loadAgentList, loadList, user]);

  // 초기 목록 조회 + 500ms 실행 중 상태 폴링 + 매 정시+10초 예약 실행 자동 확인
  useEffect(() => {
    void loadList(false);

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
          const prevUuids = new Set(itemsRef.current.map((i) => i.sandbox_uuid));
          const latest = await loadList(false);
          const addedRunning = latest.filter(
            (i) => !prevUuids.has(i.sandbox_uuid) && parseStatus(i.sandbox_status).group === 'running'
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
      if (sandboxRevealTimerRef.current !== null) window.clearTimeout(sandboxRevealTimerRef.current);
      if (agentRevealTimerRef.current !== null) window.clearTimeout(agentRevealTimerRef.current);
      if (schedulerRevealTimerRef.current !== null) window.clearTimeout(schedulerRevealTimerRef.current);
    };
  }, [loadList, pollRunningAgentStatuses, pollRunningStatuses, showToast, t]);

  const createSandboxFromUrl = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      if (!rawUrl || !rawUrl.trim()) return false;
      try {
        await apiPostSandbox(rawUrl, Boolean(userRef.current));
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
        const res = await apiGetReportPdf(uuid);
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

  const retrySandbox = useCallback(
    async (uuid: string) => {
      const key = `retry:${uuid}`;
      if (pendingRef.current.has(key)) return;
      const target = itemsRef.current.find((i) => i.sandbox_uuid === uuid);
      if (!target || !target.github_url) return;

      setPendingKey(key, true);
      try {
        const isAuthenticated = Boolean(userRef.current);
        await apiPostSandbox(target.github_url, isAuthenticated);
        await apiDeleteSandbox(uuid, isAuthenticated);
        setItems((prev) => {
          const next = prev.filter((i) => i.sandbox_uuid !== uuid);
          itemsRef.current = next;
          return next;
        });
        showToast(t('toast.scanRetried', { url: target.github_url }));
        await loadList(false);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [loadList, setPendingKey, showToast, t]
  );

  const removeSandbox = useCallback(
    async (uuid: string) => {
      const key = `delete:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        await apiDeleteSandbox(uuid, Boolean(userRef.current));
        const removed = itemsRef.current.find((i) => i.sandbox_uuid === uuid);
        setItems((prev) => {
          const next = prev.filter((i) => i.sandbox_uuid !== uuid);
          itemsRef.current = next;
          return next;
        });
        reportCacheRef.current.delete(uuid);
        const removedUrl = removed?.github_url || '';
        const isFailed = Boolean(removed && parseStatus(removed.sandbox_status).group === 'failed');
        const message = isFailed
          ? t('toast.failedSandboxDeleted', { url: removedUrl })
          : t('toast.reportDeleted', { url: removedUrl });
        showToast(message.trim());
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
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
        await loadSchedulerList(false);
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
        await apiPostSandbox(target.github_url, Boolean(userRef.current));
        showToast(t('toast.scanCreated', { url: target.github_url }));
        await loadList(false);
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
        setSchedulers((prev) => {
          const next = prev.filter((i) => i.scheduler_uuid !== uuid);
          schedulersRef.current = next;
          return next;
        });
        showToast(t('toast.schedulerDeleted', { url: removed?.github_url || '' }).trim());
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
  );

  const getCachedReport = useCallback((uuid: string) => {
    return reportCacheRef.current.get(uuid);
  }, []);

  const fetchReport = useCallback(async (uuid: string, forceReload = false): Promise<NormalizedReport> => {
    if (!forceReload) {
      const cached = reportCacheRef.current.get(uuid);
      if (cached) return cached;
    }
    const res = await apiGetReport(uuid, Boolean(userRef.current));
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

      if (agentItemsRef.current.some((item) => item.sandbox_uuid === uuid && isActiveAgentPhase(item.agent_phase))) {
        showToast(t('toast.aiVerifyAlreadyQueued', { url: githubUrl }));
        return false;
      }

      setPendingKey(key, true);
      try {
        const res = await apiPostAgent(uuid);
        const created: AgentJobItem = res.data ?? {
          sandbox_uuid: uuid,
          github_url: githubUrl,
          agent_phase: 'queued',
          processed_vulns: 0,
          total_vulns: 0,
          current_vuln_id: null,
          percent: 0,
          error_message: null,
          created_at: Math.floor(Date.now() / 1000),
          completed_at: null,
        };
        const nextList = [
          ...agentItemsRef.current.filter((item) => item.sandbox_uuid !== uuid),
          created,
        ];
        agentItemsRef.current = nextList;
        setAgentItems(nextList);
        aiReportCacheRef.current.delete(uuid);
        showToast(t('toast.aiVerifyStarted', { url: githubUrl }));
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          showToast(t('toast.aiVerifyAlreadyQueued', { url: githubUrl }));
          void loadAgentList(false);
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
        const target = agentItemsRef.current.find((entry) => entry.sandbox_uuid === uuid);
        const next = agentItemsRef.current.filter((entry) => entry.sandbox_uuid !== uuid);
        agentItemsRef.current = next;
        setAgentItems(next);
        aiReportCacheRef.current.delete(uuid);
        if (target) showToast(t('toast.aiReportDeleted', { url: target.github_url }));
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
  );

  const removeAiFailed = useCallback(
    async (uuid: string) => {
      const key = `ai-delete:${uuid}`;
      if (pendingRef.current.has(key)) return;
      setPendingKey(key, true);
      try {
        await apiDeleteAgent(uuid);
        const target = agentItemsRef.current.find((entry) => entry.sandbox_uuid === uuid);
        const next = agentItemsRef.current.filter((entry) => entry.sandbox_uuid !== uuid);
        agentItemsRef.current = next;
        setAgentItems(next);
        if (target) showToast(t('toast.aiFailedDeleted', { url: target.github_url }));
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : t('toast.requestError'));
      } finally {
        setPendingKey(key, false);
      }
    },
    [setPendingKey, showToast, t]
  );

  const retryAiFailed = useCallback(
    async (uuid: string) => {
      const target = agentItemsRef.current.find((entry) => entry.sandbox_uuid === uuid);
      if (!target) return;
      await enqueueAiVerification(target.sandbox_uuid, target.github_url);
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
          sandbox_uuid: item.sandbox_uuid,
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
          sandbox_uuid: item.sandbox_uuid,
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
          sandbox_uuid: item.sandbox_uuid,
          github_url: item.github_url,
          errorMessage: item.error_message || t('toast.aiVerifyFailed', { url: '' }).trim(),
          processedVulns: Number(item.processed_vulns ?? 0),
          totalVulns: Number(item.total_vulns ?? 0),
          percent: Number(item.percent ?? 0),
          created_at: item.created_at ?? null,
        })),
    [agentItems, t]
  );

  const counts = useMemo(() => {
    let running = 0;
    let completed = 0;
    let failed = 0;
    items.forEach((item) => {
      const g = parseStatus(item.sandbox_status).group;
      if (g === 'running') running += 1;
      else if (g === 'completed') completed += 1;
      else if (g === 'failed') failed += 1;
    });
    return { running, completed, failed };
  }, [items]);

  const value = useMemo<AppDataContextValue>(
    () => ({
      items,
      aiVerifyingItems,
      aiCompletedItems,
      aiFailedItems,
      schedulers,
      sandboxLoading,
      sandboxLoaded,
      sandboxRevealing,
      sandboxErrorStatus,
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
      loadList,
      loadAgentList,
      loadSchedulerList,
      createSandboxFromUrl,
      downloadPdf,
      retrySandbox,
      removeSandbox,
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
      aiVerifyingItems,
      aiCompletedItems,
      aiFailedItems,
      schedulers,
      sandboxLoading,
      sandboxLoaded,
      sandboxRevealing,
      sandboxErrorStatus,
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
      loadList,
      loadAgentList,
      loadSchedulerList,
      createSandboxFromUrl,
      downloadPdf,
      retrySandbox,
      removeSandbox,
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
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}
