import { Fragment } from 'react';
import { REPORT_SEVERITY_META } from '../../constants/report';
import { useI18n } from '../../context/I18nContext';
import type { NormalizedReport, ReportFilterState, ReportTab } from '../../types';
import { getReportLanguageLabel, getScannerFilterValue } from '../../utils/report';
import { CloseSmIcon } from '../Icons';

interface ReportToolbarProps {
  report: NormalizedReport | null;
  loading: boolean;
  error: string | null;
  filters: ReportFilterState;
  filteredCount: number;
  revealing: boolean;
  onTabChange: (tab: ReportTab) => void;
  onResetFilters: () => void;
}

export function ReportToolbar({
  report,
  loading,
  error,
  filters,
  filteredCount,
  revealing,
  onTabChange,
  onResetFilters,
}: ReportToolbarProps) {
  const { locale, t } = useI18n();

  if (loading) {
    return (
      <div className="cf-report-toolbar" id="reportToolbar">
        <div className="cf-rpt-toolbar-left">
          <div className="cf-rpt-list-meta" id="reportListMeta">
            {t('report.toolbar.vulns')} <span className="cf-skel cf-skel-text" style={{ width: 34, height: 13 }} />
          </div>
        </div>
        <div className="cf-rpt-seg-tabs is-loading" role="tablist" aria-label={t('report.toolbar.viewToggleAria')}>
          <button type="button" className="cf-rpt-seg-tab is-active" disabled>
            {t('report.toolbar.tabVulns')}
          </button>
          <button type="button" className="cf-rpt-seg-tab" disabled>
            {t('report.toolbar.tabPackages')}
          </button>
        </div>
      </div>
    );
  }

  if (!report || error) return null;

  const isPkgTab = filters.tab === 'packages';
  const hasSevFilter = filters.severity !== 'ALL';
  const hasToolFilter = filters.tool !== 'ALL';
  const hasLangFilter = filters.language !== 'ALL';
  const hasPkgFilter = Boolean(filters.packageFilter);
  const hasAnyFilter = hasSevFilter || hasToolFilter || hasLangFilter || (!isPkgTab && hasPkgFilter);

  const filterPairs: Array<{ key: string; value: string; color?: string; isSev?: boolean }> = [];
  if (filters.severity !== 'ALL') {
    const sevMeta = REPORT_SEVERITY_META[filters.severity];
    filterPairs.push({
      key: t('report.toolbar.filterKeys.severity'),
      value: sevMeta?.label || filters.severity,
      color: sevMeta?.color,
      isSev: true,
    });
  }
  if (hasToolFilter) {
    filterPairs.push({
      key: t('report.toolbar.filterKeys.detection'),
      value: getScannerFilterValue(filters.tool, locale),
    });
  }
  if (hasLangFilter) {
    filterPairs.push({
      key: t('report.toolbar.filterKeys.language'),
      value: getReportLanguageLabel(filters.language, report),
    });
  }
  if (!isPkgTab && filters.packageFilter) {
    filterPairs.push({
      key: t('report.toolbar.filterKeys.package'),
      value: filters.packageFilter.label,
    });
  }

  const total = isPkgTab ? (report.packages?.length ?? 0) : (report.summary?.total ?? 0);
  const countText =
    filteredCount === total
      ? t(isPkgTab ? 'report.toolbar.countPackages' : 'report.toolbar.countItems', { count: total })
      : t(isPkgTab ? 'report.toolbar.filteredPackages' : 'report.toolbar.filteredItems', {
          filtered: filteredCount,
          total,
        });

  return (
    <div className={`cf-report-toolbar${revealing ? ' is-revealing' : ''}`} id="reportToolbar">
      <div className="cf-rpt-toolbar-left">
        <div className="cf-rpt-list-meta" id="reportListMeta">
          {filterPairs.length === 0 ? (
            <>
              {isPkgTab ? t('report.toolbar.packageVulns') : t('report.toolbar.vulns')}{' '}
              <span className="cf-rpt-list-count">{countText}</span>
            </>
          ) : (
            <>
              {filterPairs.map((pair, idx) => (
                <Fragment key={`${pair.key}-${pair.value}`}>
                  {idx > 0 && <span className="cf-rpt-filter-sep" aria-hidden="true" />}
                  <span className="cf-rpt-filter-pair">
                    <span className="cf-rpt-filter-key">{pair.key}</span>
                    <span
                      className={pair.isSev ? 'cf-rpt-filter-val is-sev' : 'cf-rpt-filter-val'}
                      style={pair.color ? { color: pair.color } : undefined}
                    >
                      {pair.value}
                    </span>
                  </span>
                </Fragment>
              ))}
              <span className="cf-rpt-list-count">{countText}</span>
            </>
          )}
        </div>
        {hasAnyFilter && (
          <button
            type="button"
            className="cf-rpt-reset-btn"
            id="reportFilterResetBtn"
            title={t('report.toolbar.resetFilter')}
            aria-label={t('report.toolbar.resetFilter')}
            onClick={onResetFilters}
          >
            <CloseSmIcon />
          </button>
        )}
      </div>

      <div className="cf-rpt-seg-tabs" role="tablist" aria-label={t('report.toolbar.viewToggleAria')}>
        <button
          type="button"
          className={`cf-rpt-seg-tab${!isPkgTab ? ' is-active' : ''}`}
          role="tab"
          aria-selected={!isPkgTab}
          onClick={() => onTabChange('vulnerabilities')}
        >
          {t('report.toolbar.tabVulns')}
        </button>
        <button
          type="button"
          className={`cf-rpt-seg-tab${isPkgTab ? ' is-active' : ''}`}
          role="tab"
          aria-selected={isPkgTab}
          onClick={() => onTabChange('packages')}
        >
          {t('report.toolbar.tabPackages')}
        </button>
      </div>
    </div>
  );
}
