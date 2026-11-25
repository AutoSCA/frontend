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
import { useToast } from '../context/ToastContext';
import type {
  NormalizedReport,
  PackageFilter,
  ReportFilterState,
  ReportSeverity,
  ReportTab,
} from '../types';
import { formatLocalDateTime, formatRepoName } from '../utils/format';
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

export function ReportDetailPage() {
  const { uuid: rawUuid } = useParams<{ uuid: string }>();
  const uuid = (rawUuid || '').trim();
  const navigate = useNavigate();
  const { items, pending, downloadPdf, getCachedReport, fetchReport } = useAppData();
  const { user } = useAuth();
  const canDownloadPdf = Boolean(user);
  const authKey = user?.email ?? '__guest__';
  const { showToast } = useToast();
  const { t } = useI18n();

  const [report, setReport] = useState<NormalizedReport | null>(() =>
    uuid ? (getCachedReport(uuid) ?? null) : null
  );
  const [loading, setLoading] = useState<boolean>(() => Boolean(uuid && !getCachedReport(uuid)));
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [filters, setFilters] = useState<ReportFilterState>(INITIAL_FILTERS);
  const [visibleLimit, setVisibleLimit] = useState(REPORT_PAGE_SIZE);
  const [selectedVulnKey, setSelectedVulnKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState<boolean>(() => Boolean(uuid && getCachedReport(uuid)));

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

  const loadReport = useCallback(
    async (targetUuid: string, forceReload = false) => {
      if (!targetUuid) return;
      const seq = ++loadSeqRef.current;

      setError(null);
      setErrorStatus(null);
      setFilters(INITIAL_FILTERS);
      setVisibleLimit(REPORT_PAGE_SIZE);
      setSelectedVulnKey(null);
      if (scrollBodyRef.current) scrollBodyRef.current.scrollTop = 0;
      tableRef.current?.resetScrollTop();

      const cached = !forceReload ? getCachedReport(targetUuid) : undefined;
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
        const normalized = await fetchReport(targetUuid, forceReload);
        if (seq !== loadSeqRef.current) return;
        setReport(normalized);
        setLoading(false);
        startRevealWindow();
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        const status = err instanceof ApiError ? err.status : null;
        const message = err instanceof Error ? err.message : t('report.loadError');
        setLoading(false);
        setRevealing(false);
        setError(message);
        setErrorStatus(status);
        if (status !== 403 && status !== 404) {
          showToast(message);
        }
      }
    },
    [fetchReport, getCachedReport, showToast, startRevealWindow, t]
  );

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (!uuid) {
      navigate('/reports', { replace: true });
      return;
    }
    void loadReport(uuid, false);
  }, [uuid, authKey, loadReport, navigate]);

  useEffect(() => {
    return () => {
      if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
    };
  }, []);

  const fallbackItem = useMemo(
    () => items.find((i) => i.sandbox_uuid === uuid) ?? null,
    [items, uuid]
  );
  const sourceUrl = report?.targetSource || fallbackItem?.github_url || '';
  const repoLabel = report?.targetName || (sourceUrl ? formatRepoName(sourceUrl) : t('report.defaultTitle'));
  const hasHttpSource = /^https?:\/\//i.test(sourceUrl);
  const completedAt = useMemo(
    () => formatLocalDateTime(fallbackItem?.completed_at || report?.generatedAt),
    [fallbackItem?.completed_at, report?.generatedAt]
  );
  const pdfLoading = Boolean(uuid && pending.has(`pdf:${uuid}`));

  const filteredVulnerabilities = useMemo(
    () => filterReportVulnerabilities(report, filters),
    [report, filters]
  );
  const filteredPackages = useMemo(
    () => filterReportPackages(report, filters),
    [report, filters]
  );

  const filteredCount =
    filters.tab === 'packages' ? filteredPackages.length : filteredVulnerabilities.length;

  const drawerIndex = useMemo(() => {
    if (!selectedVulnKey) return -1;
    return filteredVulnerabilities.findIndex((v) => v._key === selectedVulnKey);
  }, [filteredVulnerabilities, selectedVulnKey]);

  const activeDrawerVuln = useMemo(() => {
    if (!selectedVulnKey || !report) return null;
    if (drawerIndex >= 0) return filteredVulnerabilities[drawerIndex];
    return report.vulnerabilities.find((v) => v._key === selectedVulnKey) ?? null;
  }, [drawerIndex, filteredVulnerabilities, report, selectedVulnKey]);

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
        setVisibleLimit((prev) => Math.max(prev, Math.min(filteredVulnerabilities.length, nextIdx + 24)));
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

  const handleReload = useCallback(() => {
    void loadReport(uuid, true);
  }, [loadReport, uuid]);

  const handleBackToList = useCallback(() => {
    navigate('/reports');
  }, [navigate]);

  if (!loading && (errorStatus === 403 || errorStatus === 404)) {
    const statusText = errorStatus === 403 ? '403 Forbidden' : '404 Not Found';
    return (
      <div className="cf-status-view cf-view" id="reportStatusView">
        <h1 className="cf-hero-heading">{statusText}</h1>
      </div>
    );
  }

  return (
    <div className="cf-list-stack cf-view" id="reportView">
      <section className="cf-sandbox-panel" id="report-section">
        <div className="cf-sandbox-header" id="reportHeader">
          {loading && !sourceUrl ? (
            <div className="cf-sandbox-title-wrap cf-report-path">
              <button
                type="button"
                className="cf-sandbox-heading cf-report-path-root"
                onClick={() => navigate('/reports')}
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
            <div className="cf-sandbox-title-wrap cf-report-path">
              <button
                type="button"
                className="cf-sandbox-heading cf-report-path-root"
                onClick={() => navigate('/reports')}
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
                  className="cf-sandbox-heading cf-report-title-link"
                >
                  {repoLabel}
                </a>
              ) : (
                <h2 className="cf-sandbox-heading">{repoLabel}</h2>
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

            {canDownloadPdf &&
              (loading && !sourceUrl ? (
                <span className="cf-skel cf-skel-header-btn" aria-hidden="true" />
              ) : !error && uuid ? (
                <button
                  type="button"
                  className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${pdfLoading ? ' is-loading' : ''}`}
                  disabled={pdfLoading}
                  aria-busy={pdfLoading || undefined}
                  title={t('sandbox.actions.downloadPdf')}
                  aria-label={t('sandbox.actions.downloadPdf')}
                  onClick={() => void downloadPdf(uuid)}
                >
                  <DownloadIcon />
                </button>
              ) : null)}
          </div>
        </div>

        <div ref={scrollBodyRef} className="cf-report-scroll" id="reportScrollBody">
          <ReportSummary
            report={report}
            loading={loading}
            error={error}
            activeSeverity={filters.severity}
            activeTool={filters.tool}
            activeLanguage={filters.language}
            revealing={revealing}
            onToggleSeverity={handleToggleSeverity}
            onToggleTool={handleToggleTool}
            onToggleLanguage={handleToggleLanguage}
          />

          <ReportToolbar
            report={report}
            loading={loading}
            error={error}
            filters={filters}
            filteredCount={filteredCount}
            revealing={revealing}
            onTabChange={handleTabChange}
            onResetFilters={handleResetFilters}
          />

          <ReportTable
            ref={tableRef}
            report={report}
            loading={loading}
            error={error}
            tab={filters.tab}
            vulnerabilities={filteredVulnerabilities}
            packages={filteredPackages}
            visibleLimit={visibleLimit}
            selectedVulnKey={selectedVulnKey}
            revealing={revealing}
            scrollBodyRef={scrollBodyRef}
            onLoadMore={handleLoadMore}
            onSelectVuln={handleSelectVuln}
            onSelectPackage={handleSelectPackage}
            onReload={handleReload}
            onBackToList={handleBackToList}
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
