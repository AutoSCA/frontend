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
  packages?: { col0?: number; col2?: number; col3?: number };
};

const LEGACY_STORAGE_KEY_REPORT_COLS = 'autosca_report_col_widths_v5';

function hasCustomColWidths(widths: StoredColWidths): boolean {
  const vulnCount = widths.vulnerabilities ? Object.keys(widths.vulnerabilities).length : 0;
  const pkgCount = widths.packages ? Object.keys(widths.packages).length : 0;
  return vulnCount > 0 || pkgCount > 0;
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
    if (parsed && typeof parsed === 'object') return parsed;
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
  scrollBodyRef: RefObject<HTMLDivElement | null>;
  onLoadMore: () => void;
  onSelectVuln: (vulnKey: string) => void;
  onSelectPackage: (pkg: PackageFilter) => void;
  onReload: () => void;
  onBackToList: () => void;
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
    scrollBodyRef,
    onLoadMore,
    onSelectVuln,
    onSelectPackage,
    onReload,
    onBackToList,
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
    const mapping: Array<[keyof StoredColWidths, 'col0' | 'col2' | 'col3', string]> = [
      ['vulnerabilities', 'col0', '--vt-col-0'],
      ['vulnerabilities', 'col2', '--vt-col-2'],
      ['vulnerabilities', 'col3', '--vt-col-3'],
      ['packages', 'col0', '--vt-pkg-col-0'],
      ['packages', 'col2', '--vt-pkg-col-2'],
      ['packages', 'col3', '--vt-pkg-col-3'],
    ];
    mapping.forEach(([tabKey, propKey, cssVar]) => {
      const val = Number(widths[tabKey]?.[propKey]);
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

  // Column resizer handlers — 3개의 경계선 위치(d0: 좌측 기준, d1/d2: 우측 기준)를 각각 독립적으로 제어
  const handleResizerDoubleClick = (isPkg: boolean, colIdx: '0' | '1' | '2') => {
    const tabKey = isPkg ? 'packages' : 'vulnerabilities';
    const defCol2 = isPkg ? 204 : 180;
    const defCol3 = isPkg ? 240 : 210;
    const defD1 = defCol2 + defCol3;
    const minCol = 24;

    const next: StoredColWidths = {
      ...colWidthsRef.current,
      [tabKey]: { ...(colWidthsRef.current[tabKey] || {}) },
    };
    const target = next[tabKey]!;
    const curCol2 = Number.isFinite(target.col2) ? Number(target.col2) : defCol2;
    const curCol3 = Number.isFinite(target.col3) ? Number(target.col3) : defCol3;

    if (colIdx === '0') {
      // 경계선 0만 기본 위치로 복원 (경계선 1·2 고정)
      delete target.col0;
    } else if (colIdx === '1') {
      // 경계선 1만 기본 위치(defD1)로 복원 (경계선 0·2 고정)
      const nextD1 = Math.max(curCol3 + minCol, defD1);
      const nextCol2 = Math.round(nextD1 - curCol3);
      if (nextCol2 === defCol2) delete target.col2;
      else target.col2 = nextCol2;
    } else if (colIdx === '2') {
      // 경계선 2만 기본 위치(defCol3)로 복원 (경계선 0·1 고정)
      const curD1 = curCol2 + curCol3;
      const nextCol3 = Math.max(minCol, Math.min(curD1 - minCol, defCol3));
      const nextCol2 = Math.round(curD1 - nextCol3);
      if (nextCol3 === defCol3) delete target.col3;
      else target.col3 = nextCol3;
      if (nextCol2 === defCol2) delete target.col2;
      else target.col2 = nextCol2;
    }
    setColWidths(next);
    saveStoredColWidths(next);
  };

  const handleResizerPointerDown = (
    e: ReactPointerEvent<HTMLSpanElement>,
    isPkg: boolean,
    colIdx: '0' | '1' | '2'
  ) => {
    if (e.button !== 0) return;
    const listEl = listRef.current;
    const handle = e.currentTarget;
    const thead = handle.closest('.cf-vuln-thead');
    if (!listEl || !thead || thead.children.length < 4) return;

    e.preventDefault();
    const tabKey = isPkg ? 'packages' : 'vulnerabilities';
    const prefix = isPkg ? '--vt-pkg-col-' : '--vt-col-';
    const startX = e.clientX;
    const w = [0, 1, 2, 3].map((i) => thead.children[i].getBoundingClientRect().width);
    const hasActionCol = thead.children.length >= 5;
    const actionW = hasActionCol ? thead.children[4].getBoundingClientRect().width || 24 : 0;
    const gapCount = thead.children.length - 1;
    const innerW = thead.clientWidth - 28 - gapCount * 14 - actionW;
    const minCol = 24;
    const startD1 = w[2] + w[3];

    handle.classList.add('is-resizing');
    document.body.classList.add('is-col-resizing');

    const latest = [...w];
    let pendingClientX = startX;
    let dragRaf: number | null = null;

    const flushResize = () => {
      dragRaf = null;
      const dx = pendingClientX - startX;
      if (colIdx === '0') {
        // 경계선 0 이동 (경계선 1·2 고정)
        const max0 = Math.max(minCol, innerW - startD1 - minCol);
        const next0 = Math.max(minCol, Math.min(max0, Math.round(w[0] + dx)));
        if (next0 !== latest[0]) {
          latest[0] = next0;
          listEl.style.setProperty(`${prefix}0`, `${next0}px`);
        }
      } else if (colIdx === '1') {
        // 경계선 1 이동 (경계선 0·2 고정)
        const max2 = Math.max(minCol, innerW - w[0] - w[3] - minCol);
        const next2 = Math.max(minCol, Math.min(max2, Math.round(w[2] - dx)));
        if (next2 !== latest[2]) {
          latest[2] = next2;
          listEl.style.setProperty(`${prefix}2`, `${next2}px`);
        }
      } else if (colIdx === '2') {
        // 경계선 2 이동 (경계선 0·1 고정: col2 + col3 = startD1 유지)
        const clampedDx = Math.max(minCol - w[2], Math.min(w[3] - minCol, Math.round(dx)));
        const next2 = Math.round(w[2] + clampedDx);
        const next3 = Math.round(startD1 - next2);
        if (next2 !== latest[2] || next3 !== latest[3]) {
          latest[2] = next2;
          latest[3] = next3;
          listEl.style.setProperty(`${prefix}2`, `${next2}px`);
          listEl.style.setProperty(`${prefix}3`, `${next3}px`);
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

      const nextSaved = { ...(colWidthsRef.current[tabKey] || {}) };
      if (colIdx === '0') nextSaved.col0 = latest[0];
      else if (colIdx === '1') nextSaved.col2 = latest[2];
      else if (colIdx === '2') {
        nextSaved.col2 = latest[2];
        nextSaved.col3 = latest[3];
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
        <div className="cf-vuln-thead" role="row">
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
            <div key={idx} className="cf-vuln-tr">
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
    return (
      <div ref={listRef} className="cf-sandbox-list cf-report-list" id="reportListContainer">
        <div className="cf-empty-box cf-report-error-inline">
          <div>{error || t('report.loadFailed')}</div>
          <div className="cf-report-error-actions">
            <button
              type="button"
              className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-primary"
              onClick={onReload}
            >
              {t('report.reload')}
            </button>
            <button type="button" className="cf-kumo-btn cf-kumo-btn-sm" onClick={onBackToList}>
              {t('report.backToList')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isPkgTab = tab === 'packages';
  const resizer = (colIdx: '0' | '1' | '2') => (
    <span
      className="cf-vt-resizer"
      role="separator"
      aria-orientation="vertical"
      title={t('report.table.resizerTitle')}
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
        <div className="cf-vuln-thead" role="row">
          <div className="cf-vt-th">
            <span className="cf-vt-th-label">{t('report.table.colSeverity')}</span>
            {resizer('0')}
          </div>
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
                const distTip = distEntries
                  .map((sev) =>
                    t('report.table.distSegLabel', {
                      label: REPORT_SEVERITY_META[sev].label,
                      count: pkg.counts[sev],
                    })
                  )
                  .join(' · ');

                return (
                  <div
                    key={pkg.key}
                    className="cf-vuln-tr is-pkg is-clickable"
                    role="button"
                    tabIndex={0}
                    aria-label={t('report.table.pkgRowAria', { pkg: pkgLabel })}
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
                    <div className="cf-vt-dist" title={distTip}>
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

                return (
                  <div
                    key={vuln._key}
                    className={`cf-vuln-tr is-clickable${isSelected ? ' is-selected' : ''}`}
                    data-vuln-key={vuln._key}
                    role="button"
                    tabIndex={0}
                    aria-label={t('report.table.vulnRowAria', { id: vuln.id, pkg: vuln.package.name })}
                    onClick={() => {
                      if (hasTextSelection()) return;
                      onSelectVuln(vuln._key);
                    }}
                    onKeyDown={(e) => onEnterOrSpace(e, () => onSelectVuln(vuln._key))}
                  >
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
