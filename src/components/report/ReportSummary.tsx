import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  REPORT_SEVERITY_META,
  REPORT_SEVERITY_ORDER,
  REPORT_TOOL_META,
  REPORT_VENN_SCANNERS,
} from '../../constants/report';
import { useI18n } from '../../context/I18nContext';
import type { NormalizedReport, ReportSeverity } from '../../types';
import {
  REPORT_VENN_GEOMETRY,
  buildSeverityDonutSlices,
  computeScannerVennCounts,
  getDonutCenterReadout,
  getDonutKeyOrder,
  getScannerFilterLabel,
  getVennGlowState,
  type DonutCenterReadout,
} from '../../utils/report';

interface ReportSummaryProps {
  report: NormalizedReport | null;
  loading: boolean;
  error: string | null;
  activeSeverity: 'ALL' | ReportSeverity;
  activeTool: string;
  activeLanguage: string;
  revealing: boolean;
  onToggleSeverity: (sev: ReportSeverity) => void;
  onToggleTool: (tool: string) => void;
  onToggleLanguage: (langKey: string) => void;
}

interface SubSlotItem {
  id: number;
  label: string;
  color: string;
  phase: 'enter-up' | 'enter-down' | 'active' | 'leave-up' | 'leave-down';
}

function DonutCenterOverlay({ readout }: { readout: DonutCenterReadout }) {
  const [displayNum, setDisplayNum] = useState(readout.value);
  const [popping, setPopping] = useState(false);
  const [subSlots, setSubSlots] = useState<SubSlotItem[]>([
    { id: 1, label: readout.label, color: readout.color, phase: 'active' },
  ]);

  const currentValRef = useRef(readout.numericValue);
  const prevKeyRef = useRef(readout.key);
  const rafRef = useRef<number | null>(null);
  const slotSeqRef = useRef(1);

  useEffect(() => {
    if (prevKeyRef.current === readout.key) {
      currentValRef.current = readout.numericValue;
      setDisplayNum(readout.value);
      setSubSlots([{ id: ++slotSeqRef.current, label: readout.label, color: readout.color, phase: 'active' }]);
      return;
    }

    const prevKey = prevKeyRef.current;
    prevKeyRef.current = readout.key;

    const reducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    const startVal = currentValRef.current;
    const endVal = readout.numericValue;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    let popRaf = 0;
    if (reducedMotion || startVal === endVal) {
      currentValRef.current = endVal;
      setDisplayNum(readout.value);
    } else {
      setPopping(false);
      popRaf = requestAnimationFrame(() => setPopping(true));

      const duration = 260;
      const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, Math.max(0, elapsed / duration));
        const eased = 1 - Math.pow(1 - t, 3);
        const val = startVal + (endVal - startVal) * eased;
        currentValRef.current = val;
        setDisplayNum(String(Math.round(val)));
        if (t < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          currentValRef.current = endVal;
          setDisplayNum(readout.value);
          rafRef.current = null;
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }

    const nextId = ++slotSeqRef.current;
    if (reducedMotion) {
      setSubSlots([{ id: nextId, label: readout.label, color: readout.color, phase: 'active' }]);
      return () => {
        if (popRaf) cancelAnimationFrame(popRaf);
      };
    }

    const goingForward = getDonutKeyOrder(readout.key) >= getDonutKeyOrder(prevKey);
    const enterPhase = goingForward ? 'enter-up' : 'enter-down';
    const leavePhase = goingForward ? 'leave-up' : 'leave-down';

    setSubSlots((prev) => {
      const active = prev.find((s) => s.phase === 'active');
      const leaving = active ? [{ ...active, phase: leavePhase as SubSlotItem['phase'] }] : [];
      return [...leaving, { id: nextId, label: readout.label, color: readout.color, phase: enterPhase }];
    });

    let cancelled = false;
    let enterRaf1 = 0;
    let enterRaf2 = 0;

    enterRaf1 = requestAnimationFrame(() => {
      enterRaf2 = requestAnimationFrame(() => {
        if (cancelled || slotSeqRef.current !== nextId) return;
        setSubSlots((prev) =>
          prev.map((s) => (s.id === nextId && s.phase === enterPhase ? { ...s, phase: 'active' } : s))
        );
      });
    });

    const cleanupTimer = window.setTimeout(() => {
      if (cancelled || slotSeqRef.current !== nextId) return;
      setSubSlots((prev) => {
        const target = prev.find((s) => s.id === nextId);
        return target
          ? [{ ...target, phase: 'active' }]
          : [{ id: nextId, label: readout.label, color: readout.color, phase: 'active' }];
      });
    }, 260);

    return () => {
      cancelled = true;
      if (popRaf) cancelAnimationFrame(popRaf);
      cancelAnimationFrame(enterRaf1);
      cancelAnimationFrame(enterRaf2);
      window.clearTimeout(cleanupTimer);
    };
  }, [readout.key, readout.numericValue, readout.value, readout.label, readout.color]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div
      className={`cf-rpt-donut-center${readout.dot ? ' has-focus' : ''}`}
      id="reportDonutCenter"
      style={{ '--donut-glow': readout.dot || 'transparent' } as CSSProperties}
    >
      <div
        className={`cf-rpt-donut-total${popping ? ' is-popping' : ''}`}
        id="reportDonutTotal"
        onAnimationEnd={() => setPopping(false)}
      >
        {displayNum}
      </div>
      <div className="cf-rpt-donut-sub-slot" id="reportDonutSubSlot">
        {subSlots.map((slot) => (
          <div
            key={slot.id}
            className={`cf-rpt-donut-sub${slot.phase !== 'active' ? ` is-${slot.phase}` : ''}`}
            style={{ color: slot.color }}
          >
            <span>{slot.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportSummary({
  report,
  loading,
  error,
  activeSeverity,
  activeTool,
  activeLanguage,
  revealing,
  onToggleSeverity,
  onToggleTool,
  onToggleLanguage,
}: ReportSummaryProps) {
  const { locale, t } = useI18n();
  const [hoveredSev, setHoveredSev] = useState<ReportSeverity | null>(null);
  const [hoveredVenn, setHoveredVenn] = useState<string | null>(null);
  const [hoveredLang, setHoveredLang] = useState<string | null>(null);

  useEffect(() => {
    setHoveredSev(null);
    setHoveredVenn(null);
    setHoveredLang(null);
  }, [report?.uuid]);

  const venn = useMemo(
    () => computeScannerVennCounts(report?.vulnerabilities ?? []),
    [report?.vulnerabilities]
  );

  if (loading) {
    const skelSevs: ReportSeverity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    return (
      <div className="cf-report-summary" id="reportSummary">
        <div className="cf-rpt-summary-block" aria-busy="true">
          <div className="cf-rpt-block-title">{t('report.summary.severity')}</div>
          <div className="cf-rpt-chart-stage">
            <div className="cf-rpt-donut-wrap">
              <svg className="cf-rpt-donut-svg" viewBox="8 8 200 200" aria-hidden="true">
                <circle className="cf-skel-svg-ring" cx="108" cy="108" r="81" fill="none" strokeWidth="22" />
              </svg>
              <div className="cf-rpt-donut-center">
                <span className="cf-skel" style={{ width: 40, height: 22, borderRadius: 5 }} />
                <div className="cf-rpt-donut-sub-slot">
                  <div className="cf-rpt-donut-sub">
                    <span>{t('report.summary.totalVulns')}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="cf-rpt-legend">
              {skelSevs.map((sev) => {
                const meta = REPORT_SEVERITY_META[sev];
                return (
                  <span key={sev} className="cf-rpt-legend-item is-static">
                    <span className="cf-rpt-legend-name">
                      <span className="cf-rpt-legend-dot" style={{ background: meta.dot }} />
                      <span className="cf-rpt-legend-label">{meta.label}</span>
                    </span>
                    <span className="cf-rpt-legend-vals">
                      <span className="cf-skel cf-skel-count" />
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="cf-rpt-summary-block" aria-busy="true">
          <div className="cf-rpt-block-title">{t('report.summary.detection')}</div>
          <div className="cf-rpt-chart-stage">
            <div className="cf-rpt-venn-wrap">
              <svg className="cf-rpt-venn-svg" viewBox={REPORT_VENN_GEOMETRY.viewBox} aria-hidden="true">
                {REPORT_VENN_GEOMETRY.circles.map((c) => (
                  <circle
                    key={c.id}
                    className="cf-skel-venn-circle"
                    cx={c.x.toFixed(2)}
                    cy={c.y.toFixed(2)}
                    r={c.r}
                  />
                ))}
              </svg>
            </div>
            <div className="cf-rpt-legend">
              {REPORT_VENN_SCANNERS.map((scanner) => {
                const meta = REPORT_TOOL_META[scanner];
                return (
                  <span key={scanner} className="cf-rpt-legend-item is-static">
                    <span className="cf-rpt-legend-name">
                      <span className="cf-rpt-legend-dot" style={{ background: meta.color }} />
                      <span className="cf-rpt-legend-label">{meta.label}</span>
                    </span>
                    <span className="cf-rpt-legend-vals">
                      <span className="cf-skel cf-skel-count" />
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="cf-rpt-summary-block" aria-busy="true">
          <div className="cf-rpt-block-title">{t('report.summary.language')}</div>
          <div className="cf-rpt-chart-stage">
            <div className="cf-rpt-lang-vtrack" aria-hidden="true">
              <span className="cf-skel cf-skel-lang-seg" />
            </div>
            <div className="cf-rpt-legend">
              {[58, 44, 52].map((w, idx) => (
                <span key={idx} className="cf-rpt-legend-item is-static">
                  <span className="cf-rpt-legend-name">
                    <span className="cf-skel" style={{ width: 8, height: 8, borderRadius: '50%' }} />
                    <span className="cf-skel cf-skel-text" style={{ width: w, height: 12 }} />
                  </span>
                  <span className="cf-rpt-legend-vals">
                    <span className="cf-skel cf-skel-count" />
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!report || error) return null;

  const total = report.summary.total || 0;
  const isSafeReport = total === 0;
  const hasSevFilter = activeSeverity !== 'ALL';
  const hasToolFilter = activeTool !== 'ALL';
  const activeExactRegion = activeTool.startsWith('exact:') ? activeTool.slice(6) : null;
  const activeExactScanners = activeExactRegion ? activeExactRegion.split('+') : [];

  const visibleSeverities: ReportSeverity[] = isSafeReport
    ? ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
    : REPORT_SEVERITY_ORDER.filter((sev) => (report.summary.bySeverity[sev] ?? 0) > 0);

  const donutSlices = isSafeReport
    ? []
    : buildSeverityDonutSlices(visibleSeverities, report.summary.bySeverity, total);

  const focusSev: ReportSeverity | null = hoveredSev || (hasSevFilter ? activeSeverity : null);
  const centerReadout = isSafeReport
    ? {
        key: 'SAFE',
        numericValue: 0,
        value: '0',
        label: 'SAFE',
        color: 'var(--sev-safe)',
        dot: 'var(--sev-safe-dot)',
      }
    : getDonutCenterReadout(report, focusSev);

  // Venn hover state
  const vennHoverIsExact = Boolean(hoveredVenn && hoveredVenn.startsWith('exact:'));
  const vennHoverExactKey = vennHoverIsExact && hoveredVenn ? hoveredVenn.slice(6) : null;
  const vennHoverScanners = vennHoverIsExact && vennHoverExactKey
    ? vennHoverExactKey.split('+').filter(Boolean)
    : hoveredVenn
      ? [hoveredVenn]
      : [];
  const vennGlow = getVennGlowState(hoveredVenn || (hasToolFilter ? activeTool : null));

  // Languages
  const languages = Array.isArray(report.languages) ? report.languages : [];
  const hasLanguages = languages.length > 0;
  const isTwoCol = !hasLanguages && !isSafeReport;
  const hasLangFilter = activeLanguage !== 'ALL';
  const langCountSum = languages.reduce((sum, item) => sum + (item.count || 0), 0);
  const canFilterLang = languages.length > 1 && langCountSum > 0;

  const onEnterOrSpace = (e: KeyboardEvent, fn: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  };

  return (
    <div
      className={`cf-report-summary${isTwoCol ? ' is-two-col' : ''}${revealing ? ' is-revealing' : ''}`}
      id="reportSummary"
      onPointerLeave={() => {
        setHoveredSev(null);
        setHoveredVenn(null);
        setHoveredLang(null);
      }}
    >
      {/* 1. Severity Donut */}
      <div className="cf-rpt-summary-block">
        <div className="cf-rpt-block-title">{t('report.summary.severity')}</div>
        <div className="cf-rpt-chart-stage" onPointerLeave={() => setHoveredSev(null)}>
          <div className={`cf-rpt-donut-wrap${hoveredSev ? ' has-hover' : ''}`} id="reportDonutWrap">
            <svg className="cf-rpt-donut-svg" viewBox="8 8 200 200" role="group" aria-label={t('report.summary.donutAria')}>
              {isSafeReport ? (
                <circle
                  className="cf-rpt-donut-slice is-static"
                  cx="108"
                  cy="108"
                  r="81"
                  fill="none"
                  stroke="var(--sev-safe-dot)"
                  strokeWidth="22"
                  aria-label={t('report.summary.noVulns')}
                />
              ) : (
                donutSlices.map((slice) => {
                  const meta = REPORT_SEVERITY_META[slice.sev];
                  const isSelected = activeSeverity === slice.sev;
                  const isDimmed = hasSevFilter && !isSelected;
                  const isHovered = hoveredSev === slice.sev;
                  const cls = `cf-rpt-donut-slice${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}${isHovered ? ' is-hovered' : ''}`;
                  const label = t('report.summary.severitySliceLabel', {
                    label: meta.label,
                    count: slice.count,
                    pct: slice.pct,
                  });

                  if (slice.isFullRing) {
                    return (
                      <circle
                        key={slice.sev}
                        className={cls}
                        cx="108"
                        cy="108"
                        r="81"
                        fill="none"
                        stroke={meta.dot}
                        strokeWidth="22"
                        role="button"
                        tabIndex={0}
                        aria-label={label}
                        onPointerEnter={() => setHoveredSev(slice.sev)}
                        onPointerLeave={() => setHoveredSev(null)}
                        onClick={() => onToggleSeverity(slice.sev)}
                        onKeyDown={(e) => onEnterOrSpace(e, () => onToggleSeverity(slice.sev))}
                      >
                        <title>{label}</title>
                      </circle>
                    );
                  }
                  return (
                    <path
                      key={slice.sev}
                      className={cls}
                      d={slice.d}
                      fill={meta.dot}
                      role="button"
                      tabIndex={0}
                      aria-label={label}
                      onPointerEnter={() => setHoveredSev(slice.sev)}
                      onPointerLeave={() => setHoveredSev(null)}
                      onClick={() => onToggleSeverity(slice.sev)}
                      onKeyDown={(e) => onEnterOrSpace(e, () => onToggleSeverity(slice.sev))}
                    >
                      <title>{label}</title>
                    </path>
                  );
                })
              )}
            </svg>
            <DonutCenterOverlay readout={centerReadout} />
          </div>

          <div className="cf-rpt-legend">
            {visibleSeverities.map((sev) => {
              const count = report.summary.bySeverity[sev] ?? 0;
              const meta = REPORT_SEVERITY_META[sev];
              if (isSafeReport) {
                return (
                  <span key={sev} className="cf-rpt-legend-item is-static">
                    <span className="cf-rpt-legend-name">
                      <span className="cf-rpt-legend-dot" style={{ background: meta.dot }} />
                      <span className="cf-rpt-legend-label">{meta.label}</span>
                    </span>
                    <span className="cf-rpt-legend-vals">
                      <b className="cf-rpt-legend-count">0</b>
                    </span>
                  </span>
                );
              }
              const isSelected = activeSeverity === sev;
              const isDimmed = hasSevFilter && !isSelected;
              const isHoverDimmed = Boolean(hoveredSev && hoveredSev !== sev);
              return (
                <button
                  key={sev}
                  type="button"
                  className={`cf-rpt-legend-item${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}${isHoverDimmed ? ' is-hover-dimmed' : ''}`}
                  onPointerEnter={() => setHoveredSev(sev)}
                  onPointerLeave={() => setHoveredSev(null)}
                  onClick={() => onToggleSeverity(sev)}
                >
                  <span className="cf-rpt-legend-name">
                    <span className="cf-rpt-legend-dot" style={{ background: meta.dot }} />
                    <span className="cf-rpt-legend-label">{meta.label}</span>
                  </span>
                  <span className="cf-rpt-legend-vals">
                    <b className="cf-rpt-legend-count">{count}</b>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Detection Venn */}
      <div className="cf-rpt-summary-block">
        <div className="cf-rpt-block-title">{t('report.summary.detection')}</div>
        <div className="cf-rpt-chart-stage" onPointerLeave={() => setHoveredVenn(null)}>
          <div
            className={`cf-rpt-venn-wrap${vennGlow.glowColor ? ' has-focus' : ''}${hoveredVenn ? ' has-hover' : ''}`}
            id="reportVennWrap"
          >
            <div
              className="cf-rpt-venn-glow"
              id="reportVennGlow"
              style={
                {
                  '--venn-gx': vennGlow.gx,
                  '--venn-gy': vennGlow.gy,
                  '--venn-glow': vennGlow.glowColor || 'transparent',
                } as CSSProperties
              }
            />
            <svg
              className="cf-rpt-venn-svg"
              viewBox={REPORT_VENN_GEOMETRY.viewBox}
              role="group"
              aria-label={t('report.summary.vennAria')}
            >
              {REPORT_VENN_GEOMETRY.regions.map((region) => {
                const count = venn.regions[region.key] ?? 0;
                const isEmpty = count === 0;
                const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                const regionLabel = getScannerFilterLabel(`exact:${region.key}`, locale);
                const isSelected = activeExactRegion === region.key;
                const isDimmed =
                  hasToolFilter &&
                  (activeExactRegion ? !isSelected : !region.scanners.includes(activeTool));
                const isHovered = Boolean(
                  hoveredVenn &&
                    (vennHoverIsExact
                      ? region.key === vennHoverExactKey
                      : region.scanners.includes(hoveredVenn))
                );
                const cls = [
                  'cf-rpt-venn-region',
                  region.isCenter ? 'is-center' : '',
                  isEmpty ? 'is-empty' : '',
                  isSelected ? 'is-active' : '',
                  isDimmed ? 'is-dimmed' : '',
                  isHovered ? 'is-hovered' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                const exactKey = `exact:${region.key}`;

                return (
                  <g
                    key={region.key}
                    className={cls}
                    data-region={region.key}
                    data-depth={region.scanners.length}
                    data-scanners={region.scanners.join(',')}
                    role={isEmpty ? undefined : 'button'}
                    tabIndex={isEmpty ? undefined : 0}
                    aria-disabled={isEmpty ? 'true' : undefined}
                    aria-label={t('report.summary.vennRegionAria', { label: regionLabel, count })}
                    onPointerEnter={() => {
                      if (!isEmpty) setHoveredVenn(exactKey);
                    }}
                    onPointerLeave={() => setHoveredVenn(null)}
                    onClick={() => {
                      if (!isEmpty) onToggleTool(exactKey);
                    }}
                    onKeyDown={(e) => {
                      if (!isEmpty) onEnterOrSpace(e, () => onToggleTool(exactKey));
                    }}
                  >
                    <title>{t('report.summary.vennRegionTitle', { label: regionLabel, count, pct })}</title>
                    <path className="cf-rpt-venn-path" d={region.d} style={{ fill: region.fill }} />
                    <text className="cf-rpt-venn-count" x={region.lx} y={region.ly}>
                      {count}
                    </text>
                  </g>
                );
              })}

              {REPORT_VENN_GEOMETRY.circles.map((c) => {
                const meta = REPORT_TOOL_META[c.id];
                const isSelected = activeTool === c.id;
                const isDimmed =
                  hasToolFilter &&
                  (activeExactRegion ? !activeExactScanners.includes(c.id) : !isSelected);
                const isHovered = Boolean(hoveredVenn && vennHoverScanners.includes(c.id));
                return (
                  <circle
                    key={c.id}
                    className={`cf-rpt-venn-ring${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}${isHovered ? ' is-hovered' : ''}`}
                    cx={c.x.toFixed(2)}
                    cy={c.y.toFixed(2)}
                    r={c.r}
                    style={{ color: meta.color, stroke: meta.color }}
                  />
                );
              })}
            </svg>
          </div>

          <div className="cf-rpt-legend">
            {REPORT_VENN_SCANNERS.map((scanner) => {
              const meta = REPORT_TOOL_META[scanner];
              const count = venn.totals[scanner] ?? 0;
              const isEmpty = count === 0;
              const isSelected = activeTool === scanner;
              const isDimmed =
                hasToolFilter &&
                (activeExactRegion ? !activeExactScanners.includes(scanner) : !isSelected);
              const isHoverDimmed = Boolean(hoveredVenn && !vennHoverScanners.includes(scanner));
              return (
                <button
                  key={scanner}
                  type="button"
                  disabled={isEmpty}
                  className={`cf-rpt-legend-item${isEmpty ? ' is-static' : ''}${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}${isHoverDimmed ? ' is-hover-dimmed' : ''}`}
                  onPointerEnter={() => {
                    if (!isEmpty) setHoveredVenn(scanner);
                  }}
                  onPointerLeave={() => setHoveredVenn(null)}
                  onClick={() => {
                    if (!isEmpty) onToggleTool(scanner);
                  }}
                >
                  <span className="cf-rpt-legend-name">
                    <span className="cf-rpt-legend-dot" style={{ background: meta.color }} />
                    <span className="cf-rpt-legend-label">{meta.label}</span>
                  </span>
                  <span className="cf-rpt-legend-vals">
                    <b className="cf-rpt-legend-count">{count}</b>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Language Vertical Bar */}
      {hasLanguages ? (
        <div className="cf-rpt-summary-block">
          <div className="cf-rpt-block-title">{t('report.summary.language')}</div>
          <div className="cf-rpt-chart-stage" onPointerLeave={() => setHoveredLang(null)}>
            <div
              className={`cf-rpt-lang-vtrack${hoveredLang ? ' has-hover' : ''}`}
              id="reportLangBarWrap"
              role="group"
              aria-label={t('report.summary.langBarAria')}
            >
              {langCountSum > 0 &&
                languages.map((lang) => {
                  const isSelected = activeLanguage === lang.key;
                  const isDimmed = hasLangFilter && !isSelected;
                  const isHovered = hoveredLang === lang.key;
                  const pctStr = lang.count > 0 && lang.pct === 0 ? '<1%' : `${lang.pct}%`;
                  const label = t('report.summary.langSegLabel', {
                    label: lang.label,
                    count: lang.count,
                    pct: pctStr,
                  });
                  const flexGrow = Math.max(lang.count, langCountSum * 0.06);

                  if (!canFilterLang) {
                    return (
                      <span
                        key={lang.key}
                        className="cf-rpt-lang-vseg is-static"
                        style={{ flex: '1 0 0', background: lang.color }}
                        title={label}
                        aria-label={label}
                      />
                    );
                  }
                  return (
                    <button
                      key={lang.key}
                      type="button"
                      className={`cf-rpt-lang-vseg${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}${isHovered ? ' is-hovered' : ''}`}
                      style={{ flex: `${flexGrow} 0 0`, background: lang.color }}
                      title={label}
                      aria-label={label}
                      onPointerEnter={() => setHoveredLang(lang.key)}
                      onPointerLeave={() => setHoveredLang(null)}
                      onClick={() => onToggleLanguage(lang.key)}
                    />
                  );
                })}
            </div>

            <div className="cf-rpt-legend">
              {languages.map((lang) => {
                const ecoTitle = lang.rawEcosystems.length
                  ? `${lang.label} (${lang.rawEcosystems.join(', ')})`
                  : lang.label;
                if (!canFilterLang) {
                  return (
                    <span key={lang.key} className="cf-rpt-legend-item is-static" title={ecoTitle}>
                      <span className="cf-rpt-legend-name">
                        <span className="cf-rpt-legend-dot" style={{ background: lang.color }} />
                        <span className="cf-rpt-legend-label">{lang.label}</span>
                      </span>
                      <span className="cf-rpt-legend-vals">
                        <b className="cf-rpt-legend-count">{lang.count}</b>
                      </span>
                    </span>
                  );
                }
                const isSelected = activeLanguage === lang.key;
                const isDimmed = hasLangFilter && !isSelected;
                const isHoverDimmed = Boolean(hoveredLang && hoveredLang !== lang.key);
                return (
                  <button
                    key={lang.key}
                    type="button"
                    className={`cf-rpt-legend-item${isSelected ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}${isHoverDimmed ? ' is-hover-dimmed' : ''}`}
                    title={ecoTitle}
                    onPointerEnter={() => setHoveredLang(lang.key)}
                    onPointerLeave={() => setHoveredLang(null)}
                    onClick={() => onToggleLanguage(lang.key)}
                  >
                    <span className="cf-rpt-legend-name">
                      <span className="cf-rpt-legend-dot" style={{ background: lang.color }} />
                      <span className="cf-rpt-legend-label">{lang.label}</span>
                    </span>
                    <span className="cf-rpt-legend-vals">
                      <b className="cf-rpt-legend-count">{lang.count}</b>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : isSafeReport ? (
        <div className="cf-rpt-summary-block">
          <div className="cf-rpt-block-title">{t('report.summary.language')}</div>
          <div className="cf-rpt-chart-stage">
            <div className="cf-rpt-lang-vtrack" aria-hidden="true" />
            <div className="cf-rpt-legend">
              <span className="cf-rpt-lang-none">{t('common.notApplicable')}</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
