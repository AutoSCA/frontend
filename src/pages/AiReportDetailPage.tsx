import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/autosca';
import { CaretRightIcon, DownloadIcon } from '../components/Icons';
import { RepoAvatar } from '../components/RepoAvatar';
import { ReportSummary } from '../components/report/ReportSummary';
import { ReportTable, type ReportTableHandle } from '../components/report/ReportTable';
import { ReportToolbar } from '../components/report/ReportToolbar';
import { VulnDetailDrawer } from '../components/report/VulnDetailDrawer';
import { REPORT_PAGE_SIZE } from '../constants/report';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type {
  NormalizedAiReport,
  PackageFilter,
  ReportFilterState,
  ReportSeverity,
  ReportTab,
} from '../types';
import { buildActionableAiReport } from '../utils/aiReport';
import { formatLocalDateTime, formatRepoName, getHttpStatusHeading } from '../utils/format';
import { filterReportPackages, filterReportVulnerabilities } from '../utils/report';

const INITIAL_FILTERS: ReportFilterState = {
  tab: 'vulnerabilities',
  severity: 'ALL',
  tool: 'ALL',
  language: 'ALL',
  sort: 'severity',
  query: '',
  packageFilter: null,
};

export function AiReportDetailPage() {
  const { uuid: rawUuid } = useParams<{ uuid: string }>();
  const uuid = (rawUuid || '').trim();
  const navigate = useNavigate();
  const { items, aiCompletedItems, pending, downloadAiPdf, getCachedAiReport, fetchAiReport } = useAppData();
  const { user, loading: authLoading } = useAuth();
  const authKey = user?.email ?? '__guest__';
  const { t } = useI18n();

  const [report, setReport] = useState<NormalizedAiReport | null>(() =>
    uuid ? (getCachedAiReport(uuid) ?? null) : null
  );
  const [loading, setLoading] = useState<boolean>(() => Boolean(uuid && !getCachedAiReport(uuid)));
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [filters, setFilters] = useState<ReportFilterState>(INITIAL_FILTERS);
  const [visibleLimit, setVisibleLimit] = useState(REPORT_PAGE_SIZE);
  const [selectedVulnKey, setSelectedVulnKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState<boolean>(() => Boolean(uuid && getCachedAiReport(uuid)));

  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<ReportTableHandle | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const loadSeqRef = useRef(0);

  const startRevealWindow = useCallback(() => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    setRevealing(true);
    revealTimerRef.current = window.setTimeout(() => {
      setRevealing(false);
      revealTimerRef.current = null;
    }, 560);
  }, []);

  const loadAiReport = useCallback(
    async (targetUuid: string, forceReload = false) => {
      if (!targetUuid) return;
      const seq = ++loadSeqRef.current;

      setErrorStatus(null);
      setFilters(INITIAL_FILTERS);
      setVisibleLimit(REPORT_PAGE_SIZE);
      setSelectedVulnKey(null);
      if (scrollBodyRef.current) scrollBodyRef.current.scrollTop = 0;
      tableRef.current?.resetScrollTop();

      const cached = !forceReload ? getCachedAiReport(targetUuid) : undefined;
      if (cached) {
        setReport(cached);
        setLoading(false);
        startRevealWindow();
        return;
      }

      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
      setRevealing(false);
      setReport(null);
      setLoading(true);
      try {
        const normalized = await fetchAiReport(targetUuid, forceReload);
        if (seq !== loadSeqRef.current) return;
        setReport(normalized);
        setLoading(false);
        startRevealWindow();
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        const status = err instanceof ApiError ? err.status : 503;
        setLoading(false);
        setRevealing(false);
        setErrorStatus(status);
      }
    },
    [fetchAiReport, getCachedAiReport, startRevealWindow]
  );

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (!user) return;
    if (!uuid) {
      navigate('/ai-reports', { replace: true });
      return;
    }
    void loadAiReport(uuid, false);
  }, [uuid, user, authKey, loadAiReport, navigate]);

  useEffect(() => {
    return () => {
      if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
    };
  }, []);

  const fallbackItem = useMemo(
    () =>
      aiCompletedItems.find((i) => i.scanner_uuid === uuid) ??
      items.find((i) => i.scanner_uuid === uuid) ??
      null,
    [aiCompletedItems, items, uuid]
  );
  const sourceUrl = report?.targetSource || fallbackItem?.github_url || '';
  const repoLabel =
    report?.targetName || (sourceUrl ? formatRepoName(sourceUrl) : t('report.defaultTitle'));
  const hasHttpSource = /^https?:\/\//i.test(sourceUrl);
  const completedAt = useMemo(
    () =>
      formatLocalDateTime(
        fallbackItem?.completed_at || report?.agentSummary?.analyzedAt || report?.generatedAt
      ),
    [fallbackItem?.completed_at, report?.agentSummary?.analyzedAt, report?.generatedAt]
  );

  const displayReport = useMemo(
    () => (report ? buildActionableAiReport(report) : null),
    [report]
  );

  const filteredVulnerabilities = useMemo(
    () => filterReportVulnerabilities(displayReport, filters),
    [displayReport, filters]
  );
  const filteredPackages = useMemo(
    () => filterReportPackages(displayReport, filters),
    [displayReport, filters]
  );

  const filteredCount =
    filters.tab === 'packages' ? filteredPackages.length : filteredVulnerabilities.length;

  const drawerIndex = useMemo(() => {
    if (!selectedVulnKey) return -1;
    return filteredVulnerabilities.findIndex((v) => v._key === selectedVulnKey);
  }, [filteredVulnerabilities, selectedVulnKey]);

  const activeDrawerVuln = useMemo(() => {
    if (!selectedVulnKey || !displayReport) return null;
    if (drawerIndex >= 0) return filteredVulnerabilities[drawerIndex];
    return displayReport.vulnerabilities.find((v) => v._key === selectedVulnKey) ?? null;
  }, [drawerIndex, filteredVulnerabilities, displayReport, selectedVulnKey]);

  const resetTableViewport = useCallback(() => {
    setVisibleLimit(REPORT_PAGE_SIZE);
    tableRef.current?.resetScrollTop();
  }, []);

  const handleToggleSeverity = useCallback(
    (sev: ReportSeverity) => {
      setFilters((prev) => ({ ...prev, severity: prev.severity === sev ? 'ALL' : sev }));
      resetTableViewport();
    },
    [resetTableViewport]
  );

  const handleToggleTool = useCallback(
    (tool: string) => {
      setFilters((prev) => ({ ...prev, tool: prev.tool === tool ? 'ALL' : tool }));
      resetTableViewport();
    },
    [resetTableViewport]
  );

  const handleToggleLanguage = useCallback(
    (langKey: string) => {
      setFilters((prev) => ({ ...prev, language: prev.language === langKey ? 'ALL' : langKey }));
      resetTableViewport();
    },
    [resetTableViewport]
  );

  const handleTabChange = useCallback(
    (nextTab: ReportTab) => {
      setFilters((prev) => {
        if (prev.tab === nextTab) return prev;
        return {
          ...prev,
          tab: nextTab,
          packageFilter: nextTab === 'packages' ? null : prev.packageFilter,
        };
      });
      resetTableViewport();
    },
    [resetTableViewport]
  );

  const handleResetFilters = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      severity: 'ALL',
      tool: 'ALL',
      language: 'ALL',
      packageFilter: null,
    }));
    resetTableViewport();
  }, [resetTableViewport]);

  const handleSelectPackage = useCallback(
    (pkg: PackageFilter) => {
      setFilters((prev) => ({
        ...prev,
        tab: 'vulnerabilities',
        packageFilter: pkg,
      }));
      resetTableViewport();
    },
    [resetTableViewport]
  );

  const handleLoadMore = useCallback(() => {
    setVisibleLimit((prev) => prev + REPORT_PAGE_SIZE);
  }, []);

  const handleStepDrawer = useCallback(
    (delta: -1 | 1) => {
      if (!selectedVulnKey) return;
      const idx = filteredVulnerabilities.findIndex((v) => v._key === selectedVulnKey);
      if (idx < 0) return;
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= filteredVulnerabilities.length) return;
      const nextVuln = filteredVulnerabilities[nextIdx];

      if (nextIdx >= visibleLimit) {
        setVisibleLimit((prev) =>
          Math.max(prev, Math.min(filteredVulnerabilities.length, nextIdx + 24))
        );
      }
      setSelectedVulnKey(nextVuln._key);
      requestAnimationFrame(() => {
        tableRef.current?.scrollRowIntoView(nextVuln._key, nextIdx);
      });
    },
    [filteredVulnerabilities, selectedVulnKey, visibleLimit]
  );

  const handleCloseDrawer = useCallback(() => {
    tableRef.current?.stopScrollAnim();
    setSelectedVulnKey(null);
  }, []);

  const handleSelectVuln = useCallback((key: string) => {
    setSelectedVulnKey(key);
  }, []);

  if (!user) return null;

  const statusHeading = !loading
    ? getHttpStatusHeading(errorStatus ?? (!report ? 503 : null))
    : null;
  if (statusHeading) {
    return (
      <div className="cf-status-view cf-view" id="aiReportStatusView">
        <h1 className="cf-hero-heading">{statusHeading}</h1>
      </div>
    );
  }

  return (
    <div className="cf-list-stack cf-view" id="aiReportView">
      <section className="cf-scanner-panel" id="ai-report-section">
        <div className="cf-scanner-header" id="aiReportHeader">
          {loading && !sourceUrl ? (
            <div className="cf-scanner-title-wrap cf-report-path">
              <span className="cf-scanner-heading cf-section-crumb">{t('nav.sectionAi')}</span>
              <span className="cf-report-path-sep" aria-hidden="true">
                <CaretRightIcon />
              </span>
              <button
                type="button"
                className="cf-scanner-heading cf-report-path-root"
                onClick={() => navigate('/ai-reports')}
              >
                {t('report.breadcrumbRoot')}
              </button>
              <span className="cf-report-path-sep" aria-hidden="true">
                <CaretRightIcon />
              </span>
              <span className="cf-skel" style={{ width: 22, height: 22, borderRadius: 5 }} />
              <span className="cf-skel" style={{ width: 180, height: 16 }} />
            </div>
          ) : (
            <div className="cf-scanner-title-wrap cf-report-path">
              <span className="cf-scanner-heading cf-section-crumb">{t('nav.sectionAi')}</span>
              <span className="cf-report-path-sep" aria-hidden="true">
                <CaretRightIcon />
              </span>
              <button
                type="button"
                className="cf-scanner-heading cf-report-path-root"
                onClick={() => navigate('/ai-reports')}
              >
                {t('report.breadcrumbRoot')}
              </button>
              <span className="cf-report-path-sep" aria-hidden="true">
                <CaretRightIcon />
              </span>
              {sourceUrl && <RepoAvatar url={sourceUrl} />}
              {hasHttpSource ? (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cf-scanner-heading cf-report-title-link"
                >
                  {repoLabel}
                </a>
              ) : (
                <h2 className="cf-scanner-heading">{repoLabel}</h2>
              )}
            </div>
          )}

          <div className="cf-report-header-actions">
            {loading && !completedAt ? (
              <span className="cf-skel cf-skel-text cf-skel-time" aria-hidden="true" />
            ) : completedAt ? (
              <time
                className="cf-report-header-time"
                dateTime={completedAt.iso}
                title={t('report.completedAtTitle', { date: completedAt.full })}
              >
                {completedAt.short}
              </time>
            ) : null}

            {loading && !sourceUrl ? (
              <span className="cf-skel cf-skel-header-btn" aria-hidden="true" />
            ) : uuid ? (
              <button
                type="button"
                className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${pending.has(`ai-pdf:${uuid}`) ? ' is-loading' : ''}`}
                disabled={pending.has(`ai-pdf:${uuid}`)}
                aria-busy={pending.has(`ai-pdf:${uuid}`) || undefined}
                title={t('scanner.actions.downloadPdf')}
                aria-label={t('scanner.actions.downloadPdf')}
                onClick={() => void downloadAiPdf(uuid)}
              >
                <DownloadIcon />
              </button>
            ) : null}
          </div>
        </div>

        <div ref={scrollBodyRef} className="cf-report-scroll" id="aiReportScrollBody">
          <ReportSummary
            report={displayReport}
            loading={loading}
            error={null}
            activeSeverity={filters.severity}
            activeTool={filters.tool}
            activeLanguage={filters.language}
            revealing={revealing}
            onToggleSeverity={handleToggleSeverity}
            onToggleTool={handleToggleTool}
            onToggleLanguage={handleToggleLanguage}
          />

          <ReportToolbar
            report={displayReport}
            loading={loading}
            error={null}
            filters={filters}
            filteredCount={filteredCount}
            revealing={revealing}
            onTabChange={handleTabChange}
            onResetFilters={handleResetFilters}
          />

          <ReportTable
            ref={tableRef}
            report={displayReport}
            loading={loading}
            error={null}
            tab={filters.tab}
            vulnerabilities={filteredVulnerabilities}
            packages={filteredPackages}
            visibleLimit={visibleLimit}
            selectedVulnKey={selectedVulnKey}
            revealing={revealing}
            showAiImpact
            scrollBodyRef={scrollBodyRef}
            onLoadMore={handleLoadMore}
            onSelectVuln={handleSelectVuln}
            onSelectPackage={handleSelectPackage}
          />
        </div>
      </section>

      <VulnDetailDrawer
        vuln={activeDrawerVuln}
        index={drawerIndex}
        total={filteredVulnerabilities.length}
        onClose={handleCloseDrawer}
        onStep={handleStepDrawer}
      />
    </div>
  );
}
