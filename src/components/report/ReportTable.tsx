import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  REPORT_SEVERITY_META,
  REPORT_SEVERITY_ORDER,
  STORAGE_KEY_REPORT_COLS,
} from '../../constants/report';
import { useI18n } from '../../context/I18nContext';
import type {
  AiReportVulnerability,
  NormalizedReport,
  PackageFilter,
  ReportPackageSummary,
  ReportTab,
  ReportVulnerability,
} from '../../types';
import { pickRecommendedFixes } from '../../utils/format';
import { CaretRightIcon } from '../Icons';
import { VersionInline } from './VersionInline';

type StoredColWidths = {
  vulnerabilities?: { col0?: number; col2?: number; col3?: number };
  aiVulnerabilities?: { col0?: number; col1?: number; col3?: number; col4?: number };
  packages?: { col0?: number; col2?: number; col3?: number };
};

const LEGACY_STORAGE_KEY_REPORT_COLS = 'autosca_report_col_widths_v5';

function hasCustomColWidths(widths: StoredColWidths): boolean {
  const vulnCount = widths.vulnerabilities ? Object.keys(widths.vulnerabilities).length : 0;
  const aiVulnCount = widths.aiVulnerabilities ? Object.keys(widths.aiVulnerabilities).length : 0;
  const pkgCount = widths.packages ? Object.keys(widths.packages).length : 0;
  return vulnCount > 0 || aiVulnCount > 0 || pkgCount > 0;
}

function loadStoredColWidths(): StoredColWidths {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REPORT_COLS);
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY_REPORT_COLS);
    if (legacy !== null) {
      localStorage.removeItem(LEGACY_STORAGE_KEY_REPORT_COLS);
      if (!raw) {
        const legacyParsed = JSON.parse(legacy) as StoredColWidths | null;
        if (legacyParsed && typeof legacyParsed === 'object' && hasCustomColWidths(legacyParsed)) {
          localStorage.setItem(STORAGE_KEY_REPORT_COLS, JSON.stringify(legacyParsed));
          return legacyParsed;
        }
      }
    }
    const parsed = raw ? (JSON.parse(raw) as StoredColWidths | null) : null;
    if (parsed && typeof parsed === 'object') {
      const aiBucket = parsed.aiVulnerabilities as Record<string, unknown> | undefined;
      if (aiBucket && ('col2' in aiBucket || 'col5' in aiBucket)) {
        delete parsed.aiVulnerabilities;
      }
      return parsed;
    }
  } catch {
    // ignore storage restriction
  }
  return {};
}

function saveStoredColWidths(widths: StoredColWidths) {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY_REPORT_COLS);
    if (hasCustomColWidths(widths)) {
      localStorage.setItem(STORAGE_KEY_REPORT_COLS, JSON.stringify(widths));
    } else {
      localStorage.removeItem(STORAGE_KEY_REPORT_COLS);
    }
  } catch {
    // ignore storage restriction
  }
}

const SKEL_PATTERNS: Array<[number, number, number, number]> = [
  [62, 138, 72, 136],
  [44, 152, 94, 128],
  [56, 132, 64, 144],
  [44, 146, 108, 124],
  [56, 140, 82, 138],
  [36, 150, 76, 120],
  [56, 136, 98, 142],
  [44, 144, 68, 130],
];

export interface ReportTableHandle {
  scrollRowIntoView: (vulnKey: string, idx: number) => void;
  stopScrollAnim: () => void;
  resetScrollTop: () => void;
}

interface ReportTableProps {
  report: NormalizedReport | null;
  loading: boolean;
  error: string | null;
  tab: ReportTab;
  vulnerabilities: ReportVulnerability[];
  packages: ReportPackageSummary[];
  visibleLimit: number;
  selectedVulnKey: string | null;
  revealing: boolean;
  showAiImpact?: boolean;
  scrollBodyRef: RefObject<HTMLDivElement | null>;
  onLoadMore: () => void;
  onSelectVuln: (vulnKey: string) => void;
  onSelectPackage: (pkg: PackageFilter) => void;
}

export const ReportTable = memo(forwardRef<ReportTableHandle, ReportTableProps>(function ReportTable(
  {
    report,
    loading,
    error,
    tab,
    vulnerabilities,
    packages,
    visibleLimit,
    selectedVulnKey,
    revealing,
    showAiImpact = false,
    scrollBodyRef,
    onLoadMore,
    onSelectVuln,
    onSelectPackage,
  },
  ref
) {
  const { locale, t } = useI18n();
  const listRef = useRef<HTMLDivElement | null>(null);
  const tbodyRef = useRef<HTMLDivElement | null>(null);
  const [colWidths, setColWidths] = useState<StoredColWidths>(loadStoredColWidths);
  const colWidthsRef = useRef<StoredColWidths>(colWidths);
  colWidthsRef.current = colWidths;
  const [skelCount, setSkelCount] = useState(4);

  const scrollAnimRef = useRef({
    raf: null as number | null,
    el: null as HTMLElement | null,
    currentTop: 0,
    targetTop: 0,
    lastTs: 0,
  });

  const stopScrollAnim = useCallback(() => {
    const anim = scrollAnimRef.current;
    if (anim.raf !== null) {
      cancelAnimationFrame(anim.raf);
      anim.raf = null;
    }
    anim.el = null;
    anim.lastTs = 0;
  }, []);

  const scrollRowIntoView = useCallback(
    (vulnKey: string, idx: number) => {
      const listEl = listRef.current;
      const tbodyEl = tbodyRef.current;
      if (!listEl || !tbodyEl) return;

      let rowEl: HTMLElement | null =
        idx >= 0 && tbodyEl.children[idx]?.getAttribute('data-vuln-key') === vulnKey
          ? (tbodyEl.children[idx] as HTMLElement)
          : null;
      if (!rowEl) {
        for (const child of Array.from(tbodyEl.children)) {
          if (child.getAttribute('data-vuln-key') === vulnKey) {
            rowEl = child as HTMLElement;
            break;
          }
        }
      }
      if (!rowEl) return;

      const isMobileScroll = window.innerWidth <= 900;
      const scrollEl = isMobileScroll ? (scrollBodyRef.current || listEl) : listEl;
      const theadEl = listEl.querySelector('.cf-vuln-thead');
      const stickyOffset = !isMobileScroll && theadEl ? theadEl.getBoundingClientRect().height : 0;

      const containerRect = scrollEl.getBoundingClientRect();
      const rowRect = rowEl.getBoundingClientRect();
      const rowContentTop = scrollEl.scrollTop + (rowRect.top - containerRect.top);
      const rowContentBottom = rowContentTop + rowRect.height;

      const anim = scrollAnimRef.current;
      const baseScrollTop = anim.raf !== null && anim.el === scrollEl ? anim.targetTop : scrollEl.scrollTop;
      const visibleTop = baseScrollTop + stickyOffset + 8;
      const visibleBottom = baseScrollTop + scrollEl.clientHeight - 8;

      let nextTop: number | null = null;
      if (rowContentBottom > visibleBottom) {
        nextTop = rowContentBottom - scrollEl.clientHeight + 12;
      } else if (rowContentTop < visibleTop) {
        nextTop = rowContentTop - stickyOffset - 12;
      }
      if (nextTop === null) return;

      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const clampedTarget = Math.max(0, Math.min(maxScroll, nextTop));

      const reducedMotion = Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
      if (reducedMotion) {
        stopScrollAnim();
        scrollEl.scrollTop = clampedTarget;
        return;
      }

      if (anim.raf === null || anim.el !== scrollEl) {
        anim.el = scrollEl;
        anim.currentTop = scrollEl.scrollTop;
        anim.lastTs = 0;
      }
      anim.targetTop = clampedTarget;

      if (anim.raf === null) {
        const tick = (now: number) => {
          const cur = scrollAnimRef.current;
          const el = cur.el;
          if (!el) {
            cur.raf = null;
            return;
          }
          const dt = cur.lastTs ? Math.min(0.05, (now - cur.lastTs) / 1000) : 0.016;
          cur.lastTs = now;

          const curMax = Math.max(0, el.scrollHeight - el.clientHeight);
          const target = Math.max(0, Math.min(curMax, cur.targetTop));
          const diff = target - cur.currentTop;

          if (Math.abs(diff) <= 0.6) {
            el.scrollTop = target;
            cur.currentTop = target;
            cur.raf = null;
            cur.el = null;
            cur.lastTs = 0;
            return;
          }

          const factor = 1 - Math.exp(-dt * 16);
          cur.currentTop += diff * factor;
          el.scrollTop = cur.currentTop;
          cur.raf = requestAnimationFrame(tick);
        };
        anim.raf = requestAnimationFrame(tick);
      }
    },
    [scrollBodyRef, stopScrollAnim]
  );

  const resetScrollTop = useCallback(() => {
    stopScrollAnim();
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [stopScrollAnim]);

  useImperativeHandle(
    ref,
    () => ({
      scrollRowIntoView,
      stopScrollAnim,
      resetScrollTop,
    }),
    [scrollRowIntoView, stopScrollAnim, resetScrollTop]
  );

  useEffect(() => {
    return () => stopScrollAnim();
  }, [stopScrollAnim]);

  // Compute dynamic skeleton row count when entering loading state
  useLayoutEffect(() => {
    if (!loading) return;
    const listEl = listRef.current;
    if (!listEl) return;
    listEl.scrollTop = 0;
    const availH = listEl.clientHeight > 60 ? listEl.clientHeight - 38 : 0;
    const count =
      availH > 0 ? Math.max(1, Math.min(SKEL_PATTERNS.length, Math.floor(availH / 46))) : 4;
    setSkelCount(count);
  }, [loading]);

  // Infinite scroll check
  const totalItemCount = tab === 'packages' ? packages.length : vulnerabilities.length;
  const checkInfiniteScroll = useCallback(() => {
    if (loading || error || !report) return;
    if (visibleLimit >= totalItemCount) return;
    const listEl = listRef.current;
    if (!listEl) return;
    const scrollEl = window.innerWidth <= 900 ? scrollBodyRef.current || listEl : listEl;
    const remainingPx = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
    if (remainingPx <= 260) {
      onLoadMore();
    }
  }, [loading, error, report, visibleLimit, totalItemCount, scrollBodyRef, onLoadMore]);

  useEffect(() => {
    const raf = requestAnimationFrame(checkInfiniteScroll);
    return () => cancelAnimationFrame(raf);
  }, [checkInfiniteScroll, tab, totalItemCount, visibleLimit]);

  useEffect(() => {
    const listEl = listRef.current;
    const scrollBodyEl = scrollBodyRef.current;
    const onScroll = () => checkInfiniteScroll();
    const onManualInput = () => stopScrollAnim();

    listEl?.addEventListener('scroll', onScroll, { passive: true });
    scrollBodyEl?.addEventListener('scroll', onScroll, { passive: true });
    listEl?.addEventListener('wheel', onManualInput, { passive: true });
    listEl?.addEventListener('touchstart', onManualInput, { passive: true });
    scrollBodyEl?.addEventListener('wheel', onManualInput, { passive: true });
    scrollBodyEl?.addEventListener('touchstart', onManualInput, { passive: true });

    return () => {
      listEl?.removeEventListener('scroll', onScroll);
      scrollBodyEl?.removeEventListener('scroll', onScroll);
      listEl?.removeEventListener('wheel', onManualInput);
      listEl?.removeEventListener('touchstart', onManualInput);
      scrollBodyEl?.removeEventListener('wheel', onManualInput);
      scrollBodyEl?.removeEventListener('touchstart', onManualInput);
    };
  }, [checkInfiniteScroll, scrollBodyRef, stopScrollAnim]);

  // Apply stored column widths imperatively so React re-renders never stomp active drag styles
  const applyColWidthsToEl = useCallback((widths: StoredColWidths) => {
    const listEl = listRef.current;
    if (!listEl) return;
    const mapping: Array<[keyof StoredColWidths, string, string]> = [
      ['vulnerabilities', 'col0', '--vt-col-0'],
      ['vulnerabilities', 'col2', '--vt-col-2'],
      ['vulnerabilities', 'col3', '--vt-col-3'],
      ['aiVulnerabilities', 'col0', '--vt-ai-col-0'],
      ['aiVulnerabilities', 'col1', '--vt-ai-col-1'],
      ['aiVulnerabilities', 'col3', '--vt-ai-col-3'],
      ['aiVulnerabilities', 'col4', '--vt-ai-col-4'],
      ['packages', 'col0', '--vt-pkg-col-0'],
      ['packages', 'col2', '--vt-pkg-col-2'],
      ['packages', 'col3', '--vt-pkg-col-3'],
    ];
    mapping.forEach(([tabKey, propKey, cssVar]) => {
      const bucket = widths[tabKey] as Record<string, number | undefined> | undefined;
      const val = Number(bucket?.[propKey]);
      if (Number.isFinite(val) && val > 0) {
        listEl.style.setProperty(cssVar, `${Math.round(val)}px`);
      } else {
        listEl.style.removeProperty(cssVar);
      }
    });
  }, []);

  useLayoutEffect(() => {
    applyColWidthsToEl(colWidths);
  }, [colWidths, loading, error, report, applyColWidthsToEl]);

  // Column resizer handlers — 경계선 위치를 각각 독립적으로 제어
  const handleResizerDoubleClick = (isPkg: boolean, colIdx: '0' | 'ai1' | '1' | '2') => {
    const isAi = !isPkg && showAiImpact;
    const tabKey: keyof StoredColWidths = isPkg
      ? 'packages'
      : isAi
        ? 'aiVulnerabilities'
        : 'vulnerabilities';
    const defRight1 = isPkg ? 204 : 180;
    const defRight2 = isPkg ? 240 : 210;
    const defD1 = defRight1 + defRight2;
    const minCol = 24;

    const right1Key = isAi ? 'col3' : 'col2';
    const right2Key = isAi ? 'col4' : 'col3';

    const curBucket = (colWidthsRef.current[tabKey] || {}) as Record<string, number | undefined>;
    const target: Record<string, number | undefined> = { ...curBucket };
    const curR1 = Number.isFinite(target[right1Key]) ? Number(target[right1Key]) : defRight1;
    const curR2 = Number.isFinite(target[right2Key]) ? Number(target[right2Key]) : defRight2;

    if (colIdx === '0') {
      delete target.col0;
    } else if (colIdx === 'ai1' && isAi) {
      delete target.col1;
    } else if (colIdx === '1') {
      const nextD1 = Math.max(curR2 + minCol, defD1);
      const nextR1 = Math.round(nextD1 - curR2);
      if (nextR1 === defRight1) delete target[right1Key];
      else target[right1Key] = nextR1;
    } else if (colIdx === '2') {
      const curD1 = curR1 + curR2;
      const nextR2 = Math.max(minCol, Math.min(curD1 - minCol, defRight2));
      const nextR1 = Math.round(curD1 - nextR2);
      if (nextR2 === defRight2) delete target[right2Key];
      else target[right2Key] = nextR2;
      if (nextR1 === defRight1) delete target[right1Key];
      else target[right1Key] = nextR1;
    }

    const next: StoredColWidths = {
      ...colWidthsRef.current,
      [tabKey]: target,
    };
    setColWidths(next);
    saveStoredColWidths(next);
  };

  const handleResizerPointerDown = (
    e: ReactPointerEvent<HTMLSpanElement>,
    isPkg: boolean,
    colIdx: '0' | 'ai1' | '1' | '2'
  ) => {
    if (e.button !== 0) return;
    const listEl = listRef.current;
    const handle = e.currentTarget;
    const thead = handle.closest('.cf-vuln-thead');
    const isAi = !isPkg && showAiImpact;
    const dataColCount = isAi ? 5 : 4;
    if (!listEl || !thead || thead.children.length < dataColCount) return;

    e.preventDefault();
    const tabKey: keyof StoredColWidths = isPkg
      ? 'packages'
      : isAi
        ? 'aiVulnerabilities'
        : 'vulnerabilities';
    const prefix = isPkg ? '--vt-pkg-col-' : isAi ? '--vt-ai-col-' : '--vt-col-';
    const startX = e.clientX;

    const w = Array.from({ length: dataColCount }, (_, i) =>
      thead.children[i].getBoundingClientRect().width
    );
    const hasActionCol = thead.children.length > dataColCount;
    const actionW = hasActionCol
      ? thead.children[dataColCount].getBoundingClientRect().width || 24
      : 0;
    const gapCount = thead.children.length - 1;
    const innerW = thead.clientWidth - 28 - gapCount * 14 - actionW;
    const minCol = 24;

    const r1Idx = isAi ? 3 : 2;
    const r2Idx = isAi ? 4 : 3;
    const startD1 = w[r1Idx] + w[r2Idx];

    handle.classList.add('is-resizing');
    document.body.classList.add('is-col-resizing');

    const latest = [...w];
    let pendingClientX = startX;
    let dragRaf: number | null = null;

    const flushResize = () => {
      dragRaf = null;
      const dx = pendingClientX - startX;
      if (colIdx === '0') {
        const fixedLeftOther = isAi ? w[1] : 0;
        const max0 = Math.max(minCol, innerW - fixedLeftOther - startD1 - minCol);
        const next0 = Math.max(minCol, Math.min(max0, Math.round(w[0] + dx)));
        if (next0 !== latest[0]) {
          latest[0] = next0;
          listEl.style.setProperty(`${prefix}0`, `${next0}px`);
        }
      } else if (colIdx === 'ai1' && isAi) {
        const max1 = Math.max(minCol, innerW - w[0] - startD1 - minCol);
        const next1 = Math.max(minCol, Math.min(max1, Math.round(w[1] + dx)));
        if (next1 !== latest[1]) {
          latest[1] = next1;
          listEl.style.setProperty(`${prefix}1`, `${next1}px`);
        }
      } else if (colIdx === '1') {
        const leftSum = isAi ? w[0] + w[1] : w[0];
        const maxR1 = Math.max(minCol, innerW - leftSum - w[r2Idx] - minCol);
        const nextR1 = Math.max(minCol, Math.min(maxR1, Math.round(w[r1Idx] - dx)));
        if (nextR1 !== latest[r1Idx]) {
          latest[r1Idx] = nextR1;
          listEl.style.setProperty(`${prefix}${r1Idx}`, `${nextR1}px`);
        }
      } else if (colIdx === '2') {
        const clampedDx = Math.max(minCol - w[r1Idx], Math.min(w[r2Idx] - minCol, Math.round(dx)));
        const nextR1 = Math.round(w[r1Idx] + clampedDx);
        const nextR2 = Math.round(startD1 - nextR1);
        if (nextR1 !== latest[r1Idx] || nextR2 !== latest[r2Idx]) {
          latest[r1Idx] = nextR1;
          latest[r2Idx] = nextR2;
          listEl.style.setProperty(`${prefix}${r1Idx}`, `${nextR1}px`);
          listEl.style.setProperty(`${prefix}${r2Idx}`, `${nextR2}px`);
        }
      }
    };

    const onMove = (ev: PointerEvent) => {
      pendingClientX = ev.clientX;
      if (dragRaf === null) {
        dragRaf = requestAnimationFrame(flushResize);
      }
    };

    const onUp = () => {
      if (dragRaf !== null) {
        cancelAnimationFrame(dragRaf);
        flushResize();
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      handle.classList.remove('is-resizing');
      document.body.classList.remove('is-col-resizing');

      const nextSaved = {
        ...((colWidthsRef.current[tabKey] || {}) as Record<string, number | undefined>),
      };
      if (colIdx === '0') nextSaved.col0 = latest[0];
      else if (colIdx === 'ai1' && isAi) nextSaved.col1 = latest[1];
      else if (colIdx === '1') nextSaved[`col${r1Idx}`] = latest[r1Idx];
      else if (colIdx === '2') {
        nextSaved[`col${r1Idx}`] = latest[r1Idx];
        nextSaved[`col${r2Idx}`] = latest[r2Idx];
      }
      const nextAll: StoredColWidths = { ...colWidthsRef.current, [tabKey]: nextSaved };
      setColWidths(nextAll);
      saveStoredColWidths(nextAll);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const hasTextSelection = () =>
    Boolean(window.getSelection && window.getSelection()?.toString().trim());

  const onEnterOrSpace = (e: KeyboardEvent, fn: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  };

  if (loading) {
    return (
      <div
        ref={listRef}
        className="cf-sandbox-list cf-report-list is-table-mode is-loading"
        id="reportListContainer"
      >
        <div className={`cf-vuln-thead${showAiImpact ? ' is-ai' : ''}`} role="row">
          {showAiImpact && (
            <div className="cf-vt-th">
              <span className="cf-vt-th-label">{t('aiVerify.detail.table.colVerdict')}</span>
            </div>
          )}
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colSeverity')}</span>
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colVuln')}</span>
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colPackage')}</span>
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colVersion')}</span>
          </div>
          <span />
        </div>
        <div className="cf-vuln-tbody" aria-hidden="true">
          {SKEL_PATTERNS.slice(0, skelCount).map(([wSev, wId, wPkg, wVer], idx) => (
            <div key={idx} className={`cf-vuln-tr${showAiImpact ? ' is-ai' : ''}`}>
              {showAiImpact && (
                <div className="cf-vt-ai-verdict">
                  <span className="cf-skel cf-skel-text" style={{ width: 52, height: 12 }} />
                  <span className="cf-skel cf-skel-text" style={{ width: 16, height: 11 }} />
                </div>
              )}
              <div className="cf-vt-sev">
                <span className="cf-skel cf-skel-text" style={{ width: wSev, height: 12 }} />
                <span className="cf-skel cf-skel-text" style={{ width: 24, height: 11 }} />
              </div>
              <div className="cf-vt-vuln">
                <span className="cf-skel cf-skel-text" style={{ width: wId, height: 13 }} />
              </div>
              <div className="cf-vt-pkg">
                <span className="cf-skel cf-skel-text" style={{ width: wPkg, height: 13 }} />
              </div>
              <div className="cf-vt-ver">
                <span className="cf-skel cf-skel-text" style={{ width: wVer, height: 12 }} />
              </div>
              <div className="cf-vt-act">
                <span className="cf-vt-chevron is-skel" aria-hidden="true">
                  <CaretRightIcon />
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !report) {
    return null;
  }

  const isPkgTab = tab === 'packages';
  const resizer = (colIdx: '0' | 'ai1' | '1' | '2') => (
    <span
      className="cf-vt-resizer"
      role="separator"
      aria-orientation="vertical"
      onPointerDown={(e) => handleResizerPointerDown(e, isPkgTab, colIdx)}
      onDoubleClick={() => handleResizerDoubleClick(isPkgTab, colIdx)}
    />
  );

  const isEmpty = totalItemCount === 0;
  const isZeroTotal = (report.summary?.total || 0) === 0;
  const emptyMsg = isZeroTotal
    ? t('report.table.emptySafe')
    : isPkgTab
      ? t('report.table.emptyFilteredPackages')
      : t('report.table.emptyFilteredVulns');

  return (
    <div
      ref={listRef}
      className={`cf-sandbox-list cf-report-list is-table-mode${revealing ? ' is-revealing' : ''}`}
      id="reportListContainer"
    >
      {isPkgTab ? (
        <div className="cf-vuln-thead is-pkg" role="row">
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colMaxSeverity')}</span>
            {resizer('0')}
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colPackage')}</span>
            {resizer('1')}
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colVersion')}</span>
            {resizer('2')}
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colSeverityDist')}</span>
          </div>
        </div>
      ) : (
        <div className={`cf-vuln-thead${showAiImpact ? ' is-ai' : ''}`} role="row">
          {showAiImpact ? (
            <>
              <div className="cf-vt-th">
                <span className="cf-vt-th-label">{t('aiVerify.detail.table.colVerdict')}</span>
                {resizer('0')}
              </div>
              <div className="cf-vt-th">
                <span className="cf-vt-th-label">{t('report.table.colSeverity')}</span>
                {resizer('ai1')}
              </div>
            </>
          ) : (
            <div className="cf-vt-th">
              <span className="cf-vt-th-label">{t('report.table.colSeverity')}</span>
              {resizer('0')}
            </div>
          )}
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colVuln')}</span>
            {resizer('1')}
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colPackage')}</span>
            {resizer('2')}
          </div>
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colVersion')}</span>
          </div>
          <span />
        </div>
      )}

      {isEmpty ? (
        <div className="cf-vuln-tbody-empty">
          <span>{emptyMsg}</span>
        </div>
      ) : (
        <div ref={tbodyRef} className="cf-vuln-tbody" id="reportTableBody">
          {isPkgTab
            ? packages.slice(0, visibleLimit).map((pkg) => {
                const sevMeta = REPORT_SEVERITY_META[pkg.highestSeverity] || REPORT_SEVERITY_META.UNKNOWN;
                const fixText = pkg.recommendedFixes?.length
                  ? pkg.recommendedFixes[0]
                  : pkg.fixedVersions?.size
                    ? t('report.version.orAbove', { version: [...pkg.fixedVersions][0] })
                    : '';
                const pkgLabel = `${pkg.name}@${pkg.version}`;
                const distEntries = REPORT_SEVERITY_ORDER.filter((sev) => (pkg.counts?.[sev] || 0) > 0);

                return (
                  <div
                    key={pkg.key}
                    className="cf-vuln-tr is-pkg is-clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (hasTextSelection()) return;
                      onSelectPackage({ key: pkg.key, label: pkgLabel });
                    }}
                    onKeyDown={(e) =>
                      onEnterOrSpace(e, () => onSelectPackage({ key: pkg.key, label: pkgLabel }))
                    }
                  >
                    <div className="cf-vt-sev">
                      <span className={`cf-vt-sev-label ${sevMeta.cls}`}>{sevMeta.label}</span>
                      {pkg.maxScore != null && (
                        <span className="cf-vt-cvss">{Number(pkg.maxScore).toFixed(1)}</span>
                      )}
                    </div>
                    <div className="cf-vt-pkg">
                      <span className="cf-vt-pkg-name" title={pkg.name}>
                        {pkg.name}
                      </span>
                    </div>
                    <div
                      className="cf-vt-ver"
                      title={
                        fixText
                          ? t('report.version.titleWithFix', { current: pkg.version, fix: fixText })
                          : t('report.version.titleUnpatched', { current: pkg.version })
                      }
                    >
                      <VersionInline currentVer={pkg.version} fixText={fixText} />
                    </div>
                    <div className="cf-vt-dist">
                      <div className="cf-vt-dist-bar" aria-hidden="true">
                        {distEntries.map((sev) => {
                          const m = REPORT_SEVERITY_META[sev];
                          const cnt = pkg.counts[sev];
                          return (
                            <span
                              key={sev}
                              className="cf-vt-dist-seg"
                              style={{ flex: `${cnt} 0 0`, background: m.dot }}
                              title={t('report.table.distSegLabel', { label: m.label, count: cnt })}
                            />
                          );
                        })}
                      </div>
                      <span className="cf-vt-dist-total">
                        <b>{pkg.total}</b>
                        <span>{t('report.table.distUnit')}</span>
                      </span>
                    </div>
                  </div>
                );
              })
            : vulnerabilities.slice(0, visibleLimit).map((vuln) => {
                const sevMeta = REPORT_SEVERITY_META[vuln.severity] || REPORT_SEVERITY_META.UNKNOWN;
                const recommended = pickRecommendedFixes(vuln.fixedVersions, vuln.package.version, locale);
                const fixText = recommended.length
                  ? recommended[0]
                  : vuln.fixedVersions.length
                    ? t('report.version.orAbove', { version: vuln.fixedVersions[0] })
                    : '';
                const isSelected = selectedVulnKey === vuln._key;
                const impact = showAiImpact
                  ? (vuln as Partial<AiReportVulnerability>).impact
                  : undefined;
                const affectedCount = impact?.affectedCount ?? 0;
                const needsReviewCount = impact?.needsReviewCount ?? 0;

                return (
                  <div
                    key={vuln._key}
                    className={`cf-vuln-tr is-clickable${showAiImpact ? ' is-ai' : ''}${isSelected ? ' is-selected' : ''}`}
                    data-vuln-key={vuln._key}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (hasTextSelection()) return;
                      onSelectVuln(vuln._key);
                    }}
                    onKeyDown={(e) => onEnterOrSpace(e, () => onSelectVuln(vuln._key))}
                  >
                    {showAiImpact && (
                      <div className="cf-vt-ai-verdict">
                        {affectedCount > 0 && needsReviewCount > 0 ? (
                          <>
                            <span className="cf-vt-ai-label is-affected">
                              {t('aiVerify.detail.table.statusAffected')}
                            </span>
                            <span className="cf-vt-ai-num">
                              {t('aiVerify.detail.table.countUnit', { count: affectedCount })}
                            </span>
                            <span className="cf-vt-ai-sep" aria-hidden="true">
                              ·
                            </span>
                            <span className="cf-vt-ai-label is-review">
                              {t('aiVerify.detail.table.statusNeedsReview')}
                            </span>
                            <span className="cf-vt-ai-num">
                              {t('aiVerify.detail.table.countUnit', { count: needsReviewCount })}
                            </span>
                          </>
                        ) : affectedCount > 0 ? (
                          <>
                            <span className="cf-vt-ai-label is-affected">
                              {t('aiVerify.detail.table.statusAffected')}
                            </span>
                            <span className="cf-vt-ai-num">
                              {t('aiVerify.detail.table.countUnit', { count: affectedCount })}
                            </span>
                          </>
                        ) : needsReviewCount > 0 ? (
                          <>
                            <span className="cf-vt-ai-label is-review">
                              {t('aiVerify.detail.table.statusNeedsReview')}
                            </span>
                            <span className="cf-vt-ai-num">
                              {t('aiVerify.detail.table.countUnit', { count: needsReviewCount })}
                            </span>
                          </>
                        ) : (
                          <span className="cf-vt-ai-label is-manual">
                            {t('aiVerify.detail.table.statusManual')}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="cf-vt-sev">
                      <span className={`cf-vt-sev-label ${sevMeta.cls}`}>{sevMeta.label}</span>
                      {vuln.cvssScore != null && (
                        <span className="cf-vt-cvss">{Number(vuln.cvssScore).toFixed(1)}</span>
                      )}
                    </div>
                    <div className="cf-vt-vuln">
                      <span className="cf-vt-id">{vuln.id}</span>
                    </div>
                    <div className="cf-vt-pkg">
                      <span className="cf-vt-pkg-name" title={vuln.package.name}>
                        {vuln.package.name}
                      </span>
                    </div>
                    <div
                      className="cf-vt-ver"
                      title={
                        fixText
                          ? t('report.version.titleWithFix', {
                              current: vuln.package.version,
                              fix: fixText,
                            })
                          : t('report.version.titleUnpatched', { current: vuln.package.version })
                      }
                    >
                      <VersionInline currentVer={vuln.package.version} fixText={fixText} />
                    </div>
                    <div className="cf-vt-act">
                      <span className="cf-vt-chevron" aria-hidden="true">
                        <CaretRightIcon />
                      </span>
                    </div>
                  </div>
                );
              })}
        </div>
      )}
    </div>
  );
}));
