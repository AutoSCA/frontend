import { REPORT_SEVERITY_ORDER } from '../constants/report';
import type {
  AgentEvidenceItem,
  AgentImpact,
  AgentImpactStatus,
  AgentMethod,
  AgentSummary,
  AgentSummaryCounts,
  AiReportVulnerability,
  NormalizedAiReport,
  ReportSeverity,
  ScannerItem,
} from '../types';
import {
  buildReportLanguageSummary,
  buildReportPackageSummary,
  getReportOverallRisk,
  normalizeReportPayload,
} from './report';

const VALID_STATUSES: ReadonlySet<string> = new Set(['affected', 'needs_review', 'not_affected']);
const VALID_METHODS: ReadonlySet<string> = new Set(['static', 'llm']);

function normalizeEvidence(
  raw: unknown,
  fallbackStatus: 'affected' | 'needs_review'
): AgentEvidenceItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AgentEvidenceItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const file = String(rec.file ?? '').trim();
    const line = Number(rec.line ?? 0);
    const code = String(rec.code ?? '').trim();
    if (!file && !code) continue;
    const rawEvStatus = String(rec.status ?? '');
    const evStatus: 'affected' | 'needs_review' =
      rawEvStatus === 'affected' || rawEvStatus === 'needs_review'
        ? rawEvStatus
        : fallbackStatus;
    const normalizedLine = Number.isFinite(line) && line > 0 ? Math.floor(line) : 1;
    const rawStartLine = Number(rec.startLine);
    const rawSnippet = Array.isArray(rec.snippet)
      ? rec.snippet.map((entry) => String(entry ?? ''))
      : undefined;
    const hasSnippet = Boolean(rawSnippet && rawSnippet.length > 0);
    const startLine =
      hasSnippet && Number.isFinite(rawStartLine) && rawStartLine > 0
        ? Math.floor(rawStartLine)
        : undefined;

    out.push({
      file: file || '-',
      line: normalizedLine,
      code,
      ...(hasSnippet ? { startLine: startLine ?? normalizedLine, snippet: rawSnippet } : {}),
      status: evStatus,
    });
  }
  return out;
}

function normalizeImpact(raw: unknown): AgentImpact {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawStatus = String(rec.status ?? '');
  const status: AgentImpactStatus = VALID_STATUSES.has(rawStatus)
    ? (rawStatus as AgentImpactStatus)
    : 'needs_review';
  const rawMethod = String(rec.method ?? '');
  const method: AgentMethod = VALID_METHODS.has(rawMethod) ? (rawMethod as AgentMethod) : 'static';
  const rawAction = rec.action === null || rec.action === undefined ? '' : String(rec.action).trim();

  const fallbackEvStatus: 'affected' | 'needs_review' =
    status === 'affected' ? 'affected' : 'needs_review';
  const evidence = normalizeEvidence(rec.evidence, fallbackEvStatus);

  const derivedAffected = evidence.filter((e) => e.status === 'affected').length;
  const derivedReview = evidence.filter((e) => e.status === 'needs_review').length;

  const rawAffected = Number(rec.affectedCount);
  const rawReview = Number(rec.needsReviewCount);
  const affectedCount =
    Number.isFinite(rawAffected) && rawAffected >= 0 ? Math.floor(rawAffected) : derivedAffected;
  const needsReviewCount =
    Number.isFinite(rawReview) && rawReview >= 0 ? Math.floor(rawReview) : derivedReview;

  return {
    status,
    method,
    affectedCount,
    needsReviewCount,
    dependencyChain: String(rec.dependencyChain ?? '').trim(),
    summary: String(rec.summary ?? '').trim(),
    evidence,
    action: rawAction || null,
  };
}

export function normalizeAiReportPayload(
  rawPayload: unknown,
  uuid: string,
  scannerItems: ScannerItem[]
): NormalizedAiReport {
  const root =
    rawPayload && typeof rawPayload === 'object' ? (rawPayload as Record<string, unknown>) : {};
  const base = normalizeReportPayload(root, uuid, scannerItems);
  const rawVulns = Array.isArray(root.vulnerabilities) ? root.vulnerabilities : [];

  const counts: AgentSummaryCounts = {
    total: base.vulnerabilities.length,
    affected: 0,
    not_affected: 0,
    needs_review: 0,
    staticFiltered: 0,
    llmAnalyzed: 0,
  };

  const vulnerabilities: AiReportVulnerability[] = base.vulnerabilities.map((vuln, idx) => {
    const rawEntry =
      rawVulns[idx] && typeof rawVulns[idx] === 'object'
        ? (rawVulns[idx] as Record<string, unknown>)
        : {};
    const impact = normalizeImpact(rawEntry.impact);
    counts[impact.status] += 1;
    if (impact.method === 'static') counts.staticFiltered += 1;
    else counts.llmAnalyzed += 1;
    return { ...vuln, impact };
  });

  const rawSummary =
    root.agentSummary && typeof root.agentSummary === 'object'
      ? (root.agentSummary as Record<string, unknown>)
      : {};
  const rawCounts =
    rawSummary.counts && typeof rawSummary.counts === 'object'
      ? (rawSummary.counts as Record<string, unknown>)
      : null;

  const agentSummary: AgentSummary = {
    analyzedAt: Number(rawSummary.analyzedAt ?? Math.floor(Date.now() / 1000)),
    elapsedSeconds: Number(rawSummary.elapsedSeconds ?? 0),
    model: String(rawSummary.model ?? ''),
    scannedSourceFiles: Number(rawSummary.scannedSourceFiles ?? 0),
    counts: rawCounts
      ? {
          total: Number(rawCounts.total ?? counts.total),
          affected: Number(rawCounts.affected ?? counts.affected),
          not_affected: Number(rawCounts.not_affected ?? counts.not_affected),
          needs_review: Number(rawCounts.needs_review ?? counts.needs_review),
          staticFiltered: Number(rawCounts.staticFiltered ?? counts.staticFiltered),
          llmAnalyzed: Number(rawCounts.llmAnalyzed ?? counts.llmAnalyzed),
        }
      : counts,
  };

  return {
    ...base,
    vulnerabilities,
    agentSummary,
  };
}

/**
 * 취약점 부분집합만으로 요약 차트·도구 벤·언어 바·패키지 요약을 재계산한 NormalizedAiReport 반환
 */
export function buildFilteredAiReport(
  report: NormalizedAiReport,
  vulns: AiReportVulnerability[]
): NormalizedAiReport {
  const bySeverity: Record<ReportSeverity, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    UNKNOWN: 0,
  };
  const byTool: Record<string, number> = {};
  let detectedByMultipleTools = 0;

  for (const v of vulns) {
    const sev: ReportSeverity = REPORT_SEVERITY_ORDER.includes(v.severity) ? v.severity : 'UNKNOWN';
    bySeverity[sev] += 1;
    const tools = Array.isArray(v.detectedBy) ? v.detectedBy : [];
    if (tools.length > 1) detectedByMultipleTools += 1;
    for (const tool of tools) {
      byTool[tool] = (byTool[tool] || 0) + 1;
    }
  }

  const packages = buildReportPackageSummary(vulns);
  const ecosystems = [
    ...new Set(vulns.map((v) => v.package?.ecosystem).filter((e): e is string => Boolean(e))),
  ];
  const languages = buildReportLanguageSummary(vulns, ecosystems);
  const maxCvss = vulns.reduce(
    (max, v) => (v.cvssScore != null && v.cvssScore > max ? v.cvssScore : max),
    0
  );

  return {
    ...report,
    ecosystems,
    languages,
    summary: {
      total: vulns.length,
      affectedPackages: packages.length,
      bySeverity,
      byTool,
      detectedByMultipleTools,
    },
    risk: getReportOverallRisk(bySeverity),
    maxCvss,
    vulnerabilities: vulns,
    packages,
  };
}

/**
 * 오탐(not_affected)을 제외한 유효 취약점(affected + needs_review)만으로
 * 요약 차트·도구 벤·언어 바·패키지 요약을 재계산한 NormalizedAiReport 반환
 */
export function buildActionableAiReport(report: NormalizedAiReport): NormalizedAiReport {
  const actionableVulns = report.vulnerabilities.filter(
    (v) => v.impact.status !== 'not_affected'
  );
  return buildFilteredAiReport(report, actionableVulns);
}
