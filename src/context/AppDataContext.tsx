import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import {
  ApiError,
  apiDeleteSandbox,
  apiDeleteScheduler,
  apiGetReport,
  apiGetReportPdf,
  apiGetSandboxList,
  apiGetSandboxStatus,
  apiGetSchedulerList,
  apiPatchScheduler,
  apiPostSandbox,
  apiPostScheduler,
} from '../api/autosca';
import { HOURLY_REFRESH_SECOND, POLL_INTERVAL_MS } from '../constants/api';
import type { NormalizedReport, SandboxItem, SchedulerItem } from '../types';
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

export interface LitStepTracker {
  prevLit: Record<string, number>;
  litAt: Record<string, number>;
}

interface AppDataContextValue {
  items: SandboxItem[];
  schedulers: SchedulerItem[];
  sandboxLoading: boolean;
  sandboxLoaded: boolean;
  sandboxRevealing: boolean;
  sandboxErrorStatus: number | null;
  schedulerLoading: boolean;
  schedulerLoaded: boolean;
  schedulerRevealing: boolean;
  schedulerErrorStatus: number | null;
  pending: Set<string>;
  counts: { running: number; completed: number; failed: number };
  litTrackerRef: MutableRefObject<LitStepTracker>;
  loadList: (silent?: boolean, showLoading?: boolean) => Promise<SandboxItem[]>;
  loadSchedulerList: (silent?: boolean, showLoading?: boolean) => Promise<void>;
  createSandboxFromUrl: (rawUrl: string) => Promise<boolean>;
  downloadPdf: (uuid: string) => Promise<void>;
  retrySandbox: (uuid: string) => Promise<void>;
  removeSandbox: (uuid: string) => Promise<void>;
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
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { t } = useI18n();

  const userRef = useRef(user);
  userRef.current = user;

  const [items, setItems] = useState<SandboxItem[]>([]);
  const [schedulers, setSchedulers] = useState<SchedulerItem[]>([]);
  const [sandboxLoading, setSandboxLoading] = useState(true);
  const [sandboxLoaded, setSandboxLoaded] = useState(false);
  const [sandboxRevealing, setSandboxRevealing] = useState(false);
  const [sandboxErrorStatus, setSandboxErrorStatus] = useState<number | null>(null);
  const [schedulerLoading, setSchedulerLoading] = useState(false);
  const [schedulerLoaded, setSchedulerLoaded] = useState(false);
  const [schedulerRevealing, setSchedulerRevealing] = useState(false);
  const [schedulerErrorStatus, setSchedulerErrorStatus] = useState<number | null>(null);
  const [pending, setPending] = useState<Set<string>>(() => new Set());

  const sandboxRevealTimerRef = useRef<number | null>(null);
  const schedulerRevealTimerRef = useRef<number | null>(null);

  const itemsRef = useRef<SandboxItem[]>(items);
  itemsRef.current = items;
  const schedulersRef = useRef<SchedulerItem[]>(schedulers);
  schedulersRef.current = schedulers;
  const pendingRef = useRef<Set<string>>(pending);
  pendingRef.current = pending;

  const sandboxLoadingRef = useRef(sandboxLoading);
  sandboxLoadingRef.current = sandboxLoading;
  const schedulerLoadingRef = useRef(schedulerLoading);
  schedulerLoadingRef.current = schedulerLoading;

  const sandboxLoadSeqRef = useRef(0);
  const schedulerLoadSeqRef = useRef(0);
  const reportCacheRef = useRef<Map<string, NormalizedReport>>(new Map());
  const litTrackerRef = useRef<LitStepTracker>({ prevLit: {}, litAt: {} });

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

  const loadList = useCallback(
    async (silent = false, showLoading = false): Promise<SandboxItem[]> => {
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
        if (!silent) showToast(t('toast.listRefreshed', { count: nextItems.length }));
        return nextItems;
      } catch (err) {
        if (seq !== sandboxLoadSeqRef.current) return itemsRef.current;
        const wasLoading = sandboxLoadingRef.current;
        const status = err instanceof ApiError ? err.status : null;
        const statusHeading = getHttpStatusHeading(status);
        if (showLoading || itemsRef.current.length === 0) {
          setSandboxErrorStatus(status);
        }
        setSandboxLoading(false);
        sandboxLoadingRef.current = false;
        setSandboxLoaded(true);
        if (wasLoading) triggerSandboxReveal();
        if (!statusHeading || (!showLoading && itemsRef.current.length > 0)) {
          showToast(err instanceof Error ? err.message : t('toast.listLoadError'));
        }
        return itemsRef.current;
      }
    },
    [showToast, t, triggerSandboxReveal]
  );

  const loadSchedulerList = useCallback(
    async (silent = false, showLoading = false) => {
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
        if (!silent) showToast(t('toast.schedulerListRefreshed', { count: nextList.length }));
      } catch (err) {
        if (seq !== schedulerLoadSeqRef.current) return;
        const wasLoading = schedulerLoadingRef.current;
        const status = err instanceof ApiError ? err.status : null;
        const statusHeading = getHttpStatusHeading(status);
        if (showLoading || schedulersRef.current.length === 0) {
          setSchedulerErrorStatus(status);
        }
        setSchedulerLoading(false);
        schedulerLoadingRef.current = false;
        setSchedulerLoaded(true);
        if (wasLoading) triggerSchedulerReveal();
        if (!statusHeading || (!showLoading && schedulersRef.current.length > 0)) {
          showToast(err instanceof Error ? err.message : t('toast.schedulerListLoadError'));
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
        const latest = await loadList(true, false);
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

  const prevAuthKeyRef = useRef<string | null>(null);
  const authKey = user?.email ?? '__guest__';

  // 로그인/로그아웃 전환 시 예약 목록 초기화 및 계정/게스트별 진단 목록 재조회
  useEffect(() => {
    if (!user) {
      schedulerLoadSeqRef.current += 1;
      setSchedulers([]);
      schedulersRef.current = [];
      setSchedulerErrorStatus(null);
      setSchedulerLoading(false);
      schedulerLoadingRef.current = false;
      setSchedulerLoaded(false);
    }

    if (prevAuthKeyRef.current === null) {
      prevAuthKeyRef.current = authKey;
      return;
    }
    if (prevAuthKeyRef.current !== authKey) {
      prevAuthKeyRef.current = authKey;
      reportCacheRef.current.clear();
      setItems([]);
      itemsRef.current = [];
      setSandboxErrorStatus(null);
      setSandboxLoaded(false);
      void loadList(true, true);
    }
  }, [authKey, loadList, user]);

  // 초기 목록 조회 + 500ms 실행 중 상태 폴링 + 매 정시+10초 예약 실행 자동 확인
  useEffect(() => {
    void loadList(true, false);

    let cancelled = false;
    let pollTimer: number | null = null;
    let hourlyTimer: number | null = null;
    let lastRefreshedHour: string | null = null;

    const pollTick = async () => {
      try {
        await pollRunningStatuses();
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
          const latest = await loadList(true, false);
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
      if (schedulerRevealTimerRef.current !== null) window.clearTimeout(schedulerRevealTimerRef.current);
    };
  }, [loadList, pollRunningStatuses, showToast, t]);

  const createSandboxFromUrl = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      if (!rawUrl || !rawUrl.trim()) return false;
      try {
        await apiPostSandbox(rawUrl, Boolean(userRef.current));
        showToast(t('toast.scanCreated', { url: rawUrl.trim() }));
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('toast.scanCreateError'));
        return false;
      }
    },
    [showToast, t]
  );

  const downloadPdf = useCallback(
    async (uuid: string) => {
      if (!userRef.current) {
        showToast(t('toast.pdfLoginRequired'));
        return;
      }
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
        showToast(err instanceof Error ? err.message : t('toast.pdfDownloadError'));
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
        await loadList(true, false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('toast.scanRetryError'));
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
        showToast(err instanceof Error ? err.message : t('toast.deleteError'));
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
        await loadSchedulerList(true, false);
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('toast.schedulerSaveError'));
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
        showToast(err instanceof Error ? err.message : t('toast.schedulerToggleError'));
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
        await loadList(true, false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('toast.schedulerRunNowError'));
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
        showToast(err instanceof Error ? err.message : t('toast.schedulerDeleteError'));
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
      schedulers,
      sandboxLoading,
      sandboxLoaded,
      sandboxRevealing,
      sandboxErrorStatus,
      schedulerLoading,
      schedulerLoaded,
      schedulerRevealing,
      schedulerErrorStatus,
      pending,
      counts,
      litTrackerRef,
      loadList,
      loadSchedulerList,
      createSandboxFromUrl,
      downloadPdf,
      retrySandbox,
      removeSandbox,
      saveScheduler,
      toggleSchedulerStatus,
      runSchedulerNow,
      removeScheduler,
      getCachedReport,
      fetchReport,
    }),
    [
      items,
      schedulers,
      sandboxLoading,
      sandboxLoaded,
      sandboxRevealing,
      sandboxErrorStatus,
      schedulerLoading,
      schedulerLoaded,
      schedulerRevealing,
      schedulerErrorStatus,
      pending,
      counts,
      loadList,
      loadSchedulerList,
      createSandboxFromUrl,
      downloadPdf,
      retrySandbox,
      removeSandbox,
      saveScheduler,
      toggleSchedulerStatus,
      runSchedulerNow,
      removeScheduler,
      getCachedReport,
      fetchReport,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}
