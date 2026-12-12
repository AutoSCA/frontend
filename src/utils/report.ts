import {
  REPORT_LANGUAGE_DEFS,
  REPORT_SEVERITY_META,
  REPORT_SEVERITY_ORDER,
  REPORT_TOOL_LABELS,
  REPORT_TOOL_META,
  REPORT_VENN_SCANNERS,
} from '../constants/report';
import { t, type Locale } from '../locales';
import type {
  NormalizedReport,
  RawVulnerability,
  ReportFilterState,
  ReportLanguageDef,
  ReportLanguageSummary,
  ReportPackageSummary,
  ReportSeverity,
  ReportSeverityOrSafe,
  ReportVulnerability,
  ResolvedLanguage,
  ScannerItem,
  SeverityMeta,
} from '../types';
import { cleanReportFileList, formatRepoName, pickRecommendedFixes } from './format';

const REPORT_LANGUAGE_ALIAS_MAP = new Map<string, ReportLanguageDef>();
const REPORT_LANGUAGE_BY_KEY = new Map<string, ReportLanguageDef>();
REPORT_LANGUAGE_DEFS.forEach((def) => {
  REPORT_LANGUAGE_BY_KEY.set(def.key, def);
  def.aliases.forEach((alias) => REPORT_LANGUAGE_ALIAS_MAP.set(alias, def));
});

export function resolveReportLanguage(rawEcosystem?: string | null, locale?: Locale): ResolvedLanguage {
  const clean = String(rawEcosystem ?? '').trim().toLowerCase();
  if (!clean) return { key: 'unknown', label: t('common.other', undefined, locale), color: '#8c95a3', matched: false };
  const exact = REPORT_LANGUAGE_ALIAS_MAP.get(clean);
  if (exact) return { key: exact.key, label: exact.label, color: exact.color, matched: true };
  const base = clean.split(':')[0].trim();
  const baseMatch = REPORT_LANGUAGE_ALIAS_MAP.get(base);
  if (baseMatch) return { key: baseMatch.key, label: baseMatch.label, color: baseMatch.color, matched: true };
  const pretty = base.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  return { key: `eco:${base}`, label: pretty || clean, color: '#8c95a3', matched: false };
}

export function getReportLanguageLabel(langKey: string, report?: NormalizedReport | null): string {
  if (!langKey || langKey === 'ALL') return '';
  const fromReport = report?.languages?.find((item) => item.key === langKey);
  if (fromReport) return fromReport.label;
  const def = REPORT_LANGUAGE_BY_KEY.get(langKey);
  if (def) return def.label;
  return langKey.startsWith('eco:') ? resolveReportLanguage(langKey.slice(4)).label : langKey;
}

export function buildReportLanguageSummary(
  vulnerabilities: ReportVulnerability[],
  fallbackEcosystems: string[] = []
): ReportLanguageSummary[] {
  const map = new Map<
    string,
    { key: string; label: string; color: string; count: number; rawEcosystems: Set<string> }
  >();
  let countedTotal = 0;

  for (const v of vulnerabilities) {
    const raw = String(v.package?.ecosystem ?? '').trim();
    if (!raw) continue;
    const lang = resolveReportLanguage(raw);
    if (!map.has(lang.key)) {
      map.set(lang.key, {
        key: lang.key,
        label: lang.label,
        color: lang.color,
        count: 0,
        rawEcosystems: new Set(),
      });
    }
    const entry = map.get(lang.key)!;
    entry.count += 1;
    entry.rawEcosystems.add(raw.toLowerCase());
    countedTotal += 1;
  }

  if (map.size === 0 && fallbackEcosystems.length > 0) {
    for (const raw of fallbackEcosystems) {
      const clean = String(raw ?? '').trim();
      if (!clean) continue;
      const lang = resolveReportLanguage(clean);
      if (!map.has(lang.key)) {
        map.set(lang.key, {
          key: lang.key,
          label: lang.label,
          color: lang.color,
          count: 0,
          rawEcosystems: new Set(),
        });
      }
      map.get(lang.key)!.rawEcosystems.add(clean.toLowerCase());
    }
  }

  return [...map.values()]
    .map((entry) => ({
      key: entry.key,
      label: entry.label,
      color: entry.color,
      count: entry.count,
      pct: countedTotal > 0 ? Math.round((entry.count / countedTotal) * 100) : 0,
      rawEcosystems: [...entry.rawEcosystems],
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface VennCircle {
  id: (typeof REPORT_VENN_SCANNERS)[number];
  x: number;
  y: number;
  r: number;
}

export interface VennRegion {
  key: string;
  scanners: string[];
  fill: string;
  d: string;
  lx: number;
  ly: number;
  isCenter?: boolean;
}

export interface VennGeometry {
  viewBox: string;
  circles: VennCircle[];
  regions: VennRegion[];
}

function buildReportVennGeometry(): VennGeometry {
  const cx = 108;
  const cy = 102;
  const R = 55;
  const d = 34;
  const sq3 = Math.sqrt(3);
  const f = (n: number) => Number(n.toFixed(2));
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  const circles: VennCircle[] = [
    { id: 'osv-scanner', x: cx, y: cy - d, r: R },
    { id: 'grype', x: cx - (d * sq3) / 2, y: cy + d / 2, r: R },
    { id: 'trivy', x: cx + (d * sq3) / 2, y: cy + d / 2, r: R },
  ];

  const intersect = (i: number, j: number, k: number) => {
    const a = circles[i];
    const b = circles[j];
    const c = circles[k];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const s = Math.hypot(dx, dy);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const h = Math.sqrt(R * R - (s / 2) * (s / 2));
    const ux = -dy / s;
    const uy = dx / s;
    const p1 = { x: mx + h * ux, y: my + h * uy };
    const p2 = { x: mx - h * ux, y: my - h * uy };
    return dist(p1, c) < dist(p2, c) ? { inner: p1, outer: p2 } : { inner: p2, outer: p1 };
  };

  const arcCmd = (
    center: { x: number; y: number },
    from: { x: number; y: number },
    to: { x: number; y: number },
    largeArc: boolean
  ) => {
    const a1 = Math.atan2(from.y - center.y, from.x - center.x);
    const a2 = Math.atan2(to.y - center.y, to.x - center.x);
    const cw = (((a2 - a1) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const sweep = largeArc ? (cw > Math.PI ? 1 : 0) : cw < Math.PI ? 1 : 0;
    return `A ${R} ${R} 0 ${largeArc ? 1 : 0} ${sweep} ${f(to.x)} ${f(to.y)}`;
  };

  type ArcSeg = [number, { x: number; y: number }, { x: number; y: number }, boolean];
  const makePath = (start: { x: number; y: number }, segs: ArcSeg[]) =>
    `M ${f(start.x)} ${f(start.y)} ${segs.map(([ci, from, to, lg]) => arcCmd(circles[ci], from, to, lg)).join(' ')} Z`;

  const p01 = intersect(0, 1, 2);
  const p02 = intersect(0, 2, 1);
  const p12 = intersect(1, 2, 0);

  const rSolo = 56;
  const rPair = 39;

  const regions: VennRegion[] = [
    {
      key: 'osv-scanner',
      scanners: ['osv-scanner'],
      fill: 'var(--venn-o)',
      d: makePath(p01.outer, [
        [0, p01.outer, p02.outer, true],
        [2, p02.outer, p12.inner, false],
        [1, p12.inner, p01.outer, false],
      ]),
      lx: f(cx),
      ly: f(cy - rSolo),
    },
    {
      key: 'grype',
      scanners: ['grype'],
      fill: 'var(--venn-g)',
      d: makePath(p12.outer, [
        [1, p12.outer, p01.outer, true],
        [0, p01.outer, p02.inner, false],
        [2, p02.inner, p12.outer, false],
      ]),
      lx: f(cx - (rSolo * sq3) / 2),
      ly: f(cy + rSolo / 2),
    },
    {
      key: 'trivy',
      scanners: ['trivy'],
      fill: 'var(--venn-t)',
      d: makePath(p02.outer, [
        [2, p02.outer, p12.outer, true],
        [1, p12.outer, p01.inner, false],
        [0, p01.inner, p02.outer, false],
      ]),
      lx: f(cx + (rSolo * sq3) / 2),
      ly: f(cy + rSolo / 2),
    },
    {
      key: 'osv-scanner+grype',
      scanners: ['osv-scanner', 'grype'],
      fill: 'var(--venn-og)',
      d: makePath(p01.outer, [
        [1, p01.outer, p12.inner, false],
        [2, p12.inner, p02.inner, false],
        [0, p02.inner, p01.outer, false],
      ]),
      lx: f(cx - (rPair * sq3) / 2),
      ly: f(cy - rPair / 2),
    },
    {
      key: 'osv-scanner+trivy',
      scanners: ['osv-scanner', 'trivy'],
      fill: 'var(--venn-ot)',
      d: makePath(p02.outer, [
        [0, p02.outer, p01.inner, false],
        [1, p01.inner, p12.inner, false],
        [2, p12.inner, p02.outer, false],
      ]),
      lx: f(cx + (rPair * sq3) / 2),
      ly: f(cy - rPair / 2),
    },
    {
      key: 'grype+trivy',
      scanners: ['grype', 'trivy'],
      fill: 'var(--venn-gt)',
      d: makePath(p12.outer, [
        [2, p12.outer, p02.inner, false],
        [0, p02.inner, p01.inner, false],
        [1, p01.inner, p12.outer, false],
      ]),
      lx: f(cx),
      ly: f(cy + rPair),
    },
    {
      key: 'osv-scanner+grype+trivy',
      scanners: ['osv-scanner', 'grype', 'trivy'],
      fill: 'var(--venn-ogt)',
      d: makePath(p12.inner, [
        [1, p12.inner, p01.inner, false],
        [0, p01.inner, p02.inner, false],
        [2, p02.inner, p12.inner, false],
      ]),
      lx: f(cx),
      ly: f(cy),
      isCenter: true,
    },
  ];

  return { viewBox: '14 6 188 176', circles, regions };
}

export const REPORT_VENN_GEOMETRY = buildReportVennGeometry();

export interface DonutSlice {
  sev: ReportSeverity;
  count: number;
  pct: number;
  isFullRing: boolean;
  d?: string;
}

export function buildSeverityDonutSlices(
  visibleSeverities: ReportSeverity[],
  bySeverity: Record<ReportSeverity, number>,
  total: number
): DonutSlice[] {
  const cx = 108;
  const cy = 108;
  const rOut = 92;
  const rIn = 70;
  const f = (n: number) => Number(n.toFixed(2));
  const pt = (r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: f(cx + r * Math.cos(rad)), y: f(cy + r * Math.sin(rad)) };
  };

  if (visibleSeverities.length === 1) {
    const sev = visibleSeverities[0];
    return [{ sev, count: bySeverity[sev] ?? total, pct: 100, isFullRing: true }];
  }

  const gapDeg = 2.4;
  const minSliceDeg = 6;
  const rawAngles = visibleSeverities.map((sev) => ((bySeverity[sev] ?? 0) / total) * 360);
  const clamped = rawAngles.map((a) => Math.max(a, minSliceDeg));
  const clampedSum = clamped.reduce((s, a) => s + a, 0);
  const normAngles = clamped.map((a) => (a / clampedSum) * 360);

  let cursor = 0;
  return visibleSeverities.map((sev, idx) => {
    const span = normAngles[idx];
    const startDeg = cursor + gapDeg / 2;
    const endDeg = cursor + span - gapDeg / 2;
    cursor += span;

    const sweepDeg = Math.max(1, endDeg - startDeg);
    const largeArc = sweepDeg > 180 ? 1 : 0;
    const p1 = pt(rOut, startDeg);
    const p2 = pt(rOut, endDeg);
    const p3 = pt(rIn, endDeg);
    const p4 = pt(rIn, startDeg);
    const d = [
      `M ${p1.x} ${p1.y}`,
      `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
      `L ${p3.x} ${p3.y}`,
      `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
      'Z',
    ].join(' ');

    const count = bySeverity[sev] ?? 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return { sev, count, pct, isFullRing: false, d };
  });
}

export function getVulnVennRegionKey(detectedBy?: string[]): string {
  const list = Array.isArray(detectedBy) ? detectedBy : [];
  return REPORT_VENN_SCANNERS.filter((s) => list.includes(s)).join('+');
}

export function computeScannerVennCounts(vulnerabilities: ReportVulnerability[]) {
  const regions: Record<string, number> = {};
  REPORT_VENN_GEOMETRY.regions.forEach((r) => {
    regions[r.key] = 0;
  });
  const totals: Record<string, number> = { 'osv-scanner': 0, grype: 0, trivy: 0 };

  vulnerabilities.forEach((v) => {
    const key = getVulnVennRegionKey(v.detectedBy);
    if (key && key in regions) regions[key] += 1;
    REPORT_VENN_SCANNERS.forEach((s) => {
      if (Array.isArray(v.detectedBy) && v.detectedBy.includes(s)) totals[s] += 1;
    });
  });

  return { regions, totals };
}

export function getScannerFilterLabel(toolFilter: string, locale?: Locale): string {
  if (!toolFilter || toolFilter === 'ALL') return '';
  if (toolFilter === 'MULTI') return t('report.scannerFilter.multi', undefined, locale);
  if (toolFilter.startsWith('exact:')) {
    const regionKey = toolFilter.slice(6);
    const parts = regionKey.split('+').filter(Boolean);
    if (parts.length === 3) return t('report.scannerFilter.common3', undefined, locale);
    if (parts.length === 2) {
      return t(
        'report.scannerFilter.common2',
        { scanners: parts.map((p) => REPORT_TOOL_LABELS[p] || p).join(' · ') },
        locale
      );
    }
    if (parts.length === 1) {
      return t('report.scannerFilter.solo', { scanner: REPORT_TOOL_LABELS[parts[0]] || parts[0] }, locale);
    }
    return '';
  }
  return t('report.scannerFilter.detected', { scanner: REPORT_TOOL_LABELS[toolFilter] || toolFilter }, locale);
}

export function getScannerFilterValue(toolFilter: string, locale?: Locale): string {
  if (!toolFilter || toolFilter === 'ALL') return '';
  if (toolFilter === 'MULTI' || toolFilter.startsWith('exact:')) {
    return getScannerFilterLabel(toolFilter, locale);
  }
  return REPORT_TOOL_LABELS[toolFilter] || toolFilter;
}

export function getReportOverallRisk(
  bySeverity?: Partial<Record<ReportSeverity, number>>
): { severity: ReportSeverityOrSafe } & SeverityMeta {
  for (const sev of REPORT_SEVERITY_ORDER) {
    if ((bySeverity?.[sev] ?? 0) > 0) return { severity: sev, ...REPORT_SEVERITY_META[sev] };
  }
  return { severity: 'SAFE', ...REPORT_SEVERITY_META.SAFE };
}

function getVulnKey(vuln: RawVulnerability, idx: number): string {
  const pkg = vuln.package || {};
  return `${idx}:${vuln.id || ''}:${pkg.name || ''}@${pkg.version || ''}`;
}

export function buildReportPackageSummary(vulnerabilities: ReportVulnerability[]): ReportPackageSummary[] {
  const pkgMap = new Map<
    string,
    {
      key: string;
      name: string;
      version: string;
      ecosystem: string;
      total: number;
      counts: Record<ReportSeverity, number>;
      maxScore: number | null;
      highestSeverity: ReportSeverity;
      fixedVersions: Set<string>;
    }
  >();

  for (const vuln of vulnerabilities) {
    const pkgKey = `${vuln.package.ecosystem || ''}|${vuln.package.name}@${vuln.package.version}`;
    if (!pkgMap.has(pkgKey)) {
      pkgMap.set(pkgKey, {
        key: pkgKey,
        name: vuln.package.name,
        version: vuln.package.version,
        ecosystem: vuln.package.ecosystem || '',
        total: 0,
        counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 },
        maxScore: null,
        highestSeverity: 'UNKNOWN',
        fixedVersions: new Set(),
      });
    }
    const entry = pkgMap.get(pkgKey)!;
    entry.total += 1;
    const sev: ReportSeverity = REPORT_SEVERITY_ORDER.includes(vuln.severity) ? vuln.severity : 'UNKNOWN';
    entry.counts[sev] = (entry.counts[sev] || 0) + 1;
    if (REPORT_SEVERITY_ORDER.indexOf(sev) < REPORT_SEVERITY_ORDER.indexOf(entry.highestSeverity)) {
      entry.highestSeverity = sev;
    }
    if (vuln.cvssScore != null && (entry.maxScore == null || Number(vuln.cvssScore) > entry.maxScore)) {
      entry.maxScore = Number(vuln.cvssScore);
    }
    vuln.fixedVersions.forEach((v) => entry.fixedVersions.add(v));
  }

  return [...pkgMap.values()]
    .map((pkg) => ({
      ...pkg,
      recommendedFixes: pickRecommendedFixes([...pkg.fixedVersions], pkg.version),
    }))
    .sort(
      (a, b) =>
        REPORT_SEVERITY_ORDER.indexOf(a.highestSeverity) - REPORT_SEVERITY_ORDER.indexOf(b.highestSeverity) ||
        b.total - a.total ||
        (b.maxScore ?? 0) - (a.maxScore ?? 0)
    );
}

export function normalizeReportPayload(
  rawData: Record<string, unknown> | undefined | null,
  uuid: string,
  scannerItems: ScannerItem[]
): NormalizedReport {
  const data = (rawData && typeof rawData === 'object' ? rawData : {}) as Record<string, any>;
  const vulnerabilities: RawVulnerability[] = Array.isArray(data.vulnerabilities) ? data.vulnerabilities : [];
  const fallbackItem = scannerItems.find((i) => i.scanner_uuid === uuid);
  const targetSource = String(data.target?.source || fallbackItem?.github_url || '');

  const bySeverity: Record<ReportSeverity, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    UNKNOWN: 0,
  };
  const byTool: Record<string, number> = {};
  let detectedByMultipleTools = 0;

  vulnerabilities.forEach((v) => {
    const rawSev = String(v.severity || 'UNKNOWN') as ReportSeverity;
    const sev: ReportSeverity = REPORT_SEVERITY_ORDER.includes(rawSev) ? rawSev : 'UNKNOWN';
    bySeverity[sev] += 1;
    const tools = Array.isArray(v.detectedBy) ? v.detectedBy : [];
    if (tools.length > 1) detectedByMultipleTools += 1;
    tools.forEach((t) => {
      byTool[t] = (byTool[t] || 0) + 1;
    });
  });

  const summary = {
    total: Number(data.summary?.total ?? vulnerabilities.length),
    affectedPackages: Number(
      data.summary?.affectedPackages ??
        data.target?.affectedPackages ??
        new Set(
          vulnerabilities.map(
            (v) => `${v.package?.ecosystem || ''}:${v.package?.name || ''}@${v.package?.version || ''}`
          )
        ).size
    ),
    bySeverity: data.summary?.bySeverity ? { ...bySeverity, ...data.summary.bySeverity } : bySeverity,
    byTool: data.summary?.byTool || byTool,
    detectedByMultipleTools: Number(data.summary?.detectedByMultipleTools ?? detectedByMultipleTools),
  };

  const ecosystems: string[] = data.target?.ecosystems?.length
    ? data.target.ecosystems
    : [...new Set(vulnerabilities.map((v) => v.package?.ecosystem).filter((e): e is string => Boolean(e)))];

  const scannedFiles = cleanReportFileList(
    data.target?.scannedFiles?.length ? data.target.scannedFiles : vulnerabilities.flatMap((v) => v.files ?? [])
  );

  const indexedVulns: ReportVulnerability[] = vulnerabilities.map((v, idx) => {
    const rawSev = String(v.severity || 'UNKNOWN') as ReportSeverity;
    const severity: ReportSeverity = REPORT_SEVERITY_ORDER.includes(rawSev) ? rawSev : 'UNKNOWN';
    return {
      _key: getVulnKey(v, idx),
      _idx: idx,
      id: String(v.id || ''),
      severity,
      cvssScore: v.cvssScore != null && !Number.isNaN(Number(v.cvssScore)) ? Number(v.cvssScore) : null,
      title: v.title ?? null,
      description: v.description ?? null,
      publishedAt: v.publishedAt ?? null,
      package: {
        name: String(v.package?.name || '-'),
        version: String(v.package?.version || '-'),
        ecosystem: String(v.package?.ecosystem || ''),
      },
      aliases: Array.isArray(v.aliases) ? v.aliases : [],
      fixedVersions: Array.isArray(v.fixedVersions) ? v.fixedVersions : [],
      cwes: Array.isArray(v.cwes) ? v.cwes : [],
      references: Array.isArray(v.references) ? v.references : [],
      files: cleanReportFileList(v.files),
      detectedBy: Array.isArray(v.detectedBy) ? v.detectedBy : [],
      sources: v.sources && typeof v.sources === 'object' ? v.sources : {},
    };
  });

  const maxCvss = indexedVulns.reduce((max, v) => (v.cvssScore != null && v.cvssScore > max ? v.cvssScore : max), 0);
  const languages = buildReportLanguageSummary(indexedVulns, ecosystems);

  return {
    uuid,
    generatedAt: data.generatedAt || null,
    targetSource,
    targetName: targetSource ? formatRepoName(targetSource) : t('report.fallbackName', { id: uuid.slice(0, 8) }),
    isUrl: /^https?:\/\//i.test(targetSource),
    ecosystems,
    languages,
    scannedFiles,
    inputs: data.inputs && typeof data.inputs === 'object' ? data.inputs : {},
    summary,
    risk: getReportOverallRisk(summary.bySeverity),
    maxCvss,
    vulnerabilities: indexedVulns,
    packages: buildReportPackageSummary(indexedVulns),
  };
}

export function filterReportVulnerabilities(
  report: NormalizedReport | null,
  filters: ReportFilterState
): ReportVulnerability[] {
  if (!report) return [];
  const { severity, tool, language, query, sort, packageFilter } = filters;
  const q = query.trim().toLowerCase();

  const filtered = report.vulnerabilities.filter((v) => {
    if (severity !== 'ALL' && v.severity !== severity) return false;
    if (tool.startsWith('exact:')) {
      if (getVulnVennRegionKey(v.detectedBy) !== tool.slice(6)) return false;
    } else if (tool === 'MULTI') {
      if (v.detectedBy.length < 2) return false;
    } else if (tool !== 'ALL') {
      if (!v.detectedBy.includes(tool)) return false;
    }
    if (language !== 'ALL') {
      if (resolveReportLanguage(v.package?.ecosystem).key !== language) return false;
    }
    if (packageFilter) {
      const pkgKey = `${v.package.ecosystem || ''}|${v.package.name}@${v.package.version}`;
      if (pkgKey !== packageFilter.key) return false;
    }
    if (q) {
      const hay = [
        v.id,
        ...v.aliases,
        v.package.name,
        v.package.version,
        v.package.ecosystem,
        v.title || '',
        ...v.cwes,
        ...v.files,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sort === 'cvss') {
    filtered.sort(
      (a, b) =>
        (b.cvssScore ?? -1) - (a.cvssScore ?? -1) ||
        REPORT_SEVERITY_ORDER.indexOf(a.severity) - REPORT_SEVERITY_ORDER.indexOf(b.severity)
    );
  } else if (sort === 'package') {
    filtered.sort(
      (a, b) =>
        String(a.package.name).localeCompare(String(b.package.name)) ||
        REPORT_SEVERITY_ORDER.indexOf(a.severity) - REPORT_SEVERITY_ORDER.indexOf(b.severity)
    );
  } else if (sort === 'published') {
    filtered.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  } else {
    filtered.sort(
      (a, b) =>
        REPORT_SEVERITY_ORDER.indexOf(a.severity) - REPORT_SEVERITY_ORDER.indexOf(b.severity) ||
        (b.cvssScore ?? -1) - (a.cvssScore ?? -1)
    );
  }

  return filtered;
}

export function filterReportPackages(
  report: NormalizedReport | null,
  filters: Pick<ReportFilterState, 'severity' | 'tool' | 'language'>
): ReportPackageSummary[] {
  if (!report) return [];
  const { severity, tool, language } = filters;
  if (severity === 'ALL' && tool === 'ALL' && language === 'ALL') {
    return report.packages || [];
  }
  const matchingVulns = report.vulnerabilities.filter((v) => {
    if (severity !== 'ALL' && v.severity !== severity) return false;
    if (tool.startsWith('exact:')) {
      if (getVulnVennRegionKey(v.detectedBy) !== tool.slice(6)) return false;
    } else if (tool === 'MULTI') {
      if (v.detectedBy.length < 2) return false;
    } else if (tool !== 'ALL') {
      if (!v.detectedBy.includes(tool)) return false;
    }
    if (language !== 'ALL') {
      if (resolveReportLanguage(v.package?.ecosystem).key !== language) return false;
    }
    return true;
  });
  return buildReportPackageSummary(matchingVulns);
}

export interface DonutCenterReadout {
  key: string;
  numericValue: number;
  value: string;
  label: string;
  color: string;
  dot: string;
}

export function getDonutCenterReadout(
  report: NormalizedReport | null,
  focusSev: ReportSeverity | null
): DonutCenterReadout {
  const total = report?.summary?.total ?? 0;
  if (total === 0) {
    return {
      key: 'ALL',
      numericValue: 0,
      value: '0',
      label: t('report.summary.totalVulns'),
      color: 'var(--kumo-subtle)',
      dot: '',
    };
  }
  if (focusSev && REPORT_SEVERITY_META[focusSev]) {
    const count = report?.summary?.bySeverity?.[focusSev] ?? 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return {
      key: focusSev,
      numericValue: count,
      value: String(count),
      label: `${REPORT_SEVERITY_META[focusSev].label} · ${pct}%`,
      color: REPORT_SEVERITY_META[focusSev].color,
      dot: REPORT_SEVERITY_META[focusSev].dot,
    };
  }
  return {
    key: 'ALL',
    numericValue: total,
    value: String(total),
    label: t('report.summary.totalVulns'),
    color: 'var(--kumo-subtle)',
    dot: '',
  };
}

export function getDonutKeyOrder(key: string): number {
  if (!key || key === 'ALL') return -1;
  const idx = REPORT_SEVERITY_ORDER.indexOf(key as ReportSeverity);
  return idx >= 0 ? idx : 99;
}

export function getVennGlowState(focusFilter: string | null) {
  if (focusFilter && focusFilter !== 'ALL') {
    if (focusFilter.startsWith('exact:')) {
      const regionKey = focusFilter.slice(6);
      const region = REPORT_VENN_GEOMETRY.regions.find((r) => r.key === regionKey);
      if (region) {
        return {
          glowColor: region.fill,
          gx: `${(((region.lx - 14) / 188) * 100).toFixed(1)}%`,
          gy: `${(((region.ly - 6) / 176) * 100).toFixed(1)}%`,
        };
      }
    } else if (REPORT_TOOL_META[focusFilter]) {
      const circle = REPORT_VENN_GEOMETRY.circles.find((c) => c.id === focusFilter);
      return {
        glowColor: REPORT_TOOL_META[focusFilter].color,
        gx: circle ? `${(((circle.x - 14) / 188) * 100).toFixed(1)}%` : '50%',
        gy: circle ? `${(((circle.y - 6) / 176) * 100).toFixed(1)}%` : '54%',
      };
    }
  }
  return { glowColor: '', gx: '50%', gy: '54%' };
}
