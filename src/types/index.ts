export type ThemeMode = 'light' | 'dark';

export interface AuthUser {
  email: string;
  name: string;
  role: number;
}

export type ScannerGroup = 'running' | 'completed' | 'failed';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface StatusCounts {
  all: number;
  running: number;
  completed: number;
  failed: number;
}

export interface SchedulerCounts {
  all: number;
  active: number;
  inactive: number;
}

export interface ScannerItem {
  scanner_uuid: string;
  github_url: string;
  scanner_status: string | number;
  created_at?: number | string | null;
  completed_at?: number | string | null;
  [key: string]: unknown;
}

export interface StatusInfo {
  code: number;
  group: ScannerGroup;
  desc: string;
  step: number;
  failedStep: number | null;
  canPdf: boolean;
  canRetry?: boolean;
  canDelete: boolean;
}

export interface SchedulerItem {
  scheduler_uuid: string;
  github_url: string;
  scheduler_day: number | string;
  scheduler_time: number | string;
  scheduler_status: number | string;
  [key: string]: unknown;
}

export type ReportSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';
export type ReportSeverityOrSafe = ReportSeverity | 'SAFE';
export type ReportTab = 'vulnerabilities' | 'packages';
export type ReportSort = 'severity' | 'cvss' | 'package' | 'published';

export interface SeverityMeta {
  label: string;
  cls: string;
  dot: string;
  color: string;
}

export interface ReportLanguageDef {
  key: string;
  label: string;
  color: string;
  aliases: string[];
}

export interface ResolvedLanguage {
  key: string;
  label: string;
  color: string;
  matched: boolean;
}

export interface ReportLanguageSummary {
  key: string;
  label: string;
  color: string;
  count: number;
  pct: number;
  rawEcosystems: string[];
}

export interface ReportPackageRef {
  name: string;
  version: string;
  ecosystem: string;
}

export interface RawVulnerability {
  id: string;
  severity?: string;
  cvssScore?: number | null;
  title?: string | null;
  description?: string | null;
  publishedAt?: string | null;
  package?: Partial<ReportPackageRef>;
  aliases?: string[];
  fixedVersions?: string[];
  cwes?: string[];
  references?: string[];
  files?: string[];
  detectedBy?: string[];
  sources?: Record<string, unknown>;
}

export interface ReportVulnerability {
  _key: string;
  _idx: number;
  id: string;
  severity: ReportSeverity;
  cvssScore: number | null;
  title: string | null;
  description: string | null;
  publishedAt: string | null;
  package: ReportPackageRef;
  aliases: string[];
  fixedVersions: string[];
  cwes: string[];
  references: string[];
  files: string[];
  detectedBy: string[];
  sources: Record<string, unknown>;
}

export interface ReportPackageSummary {
  key: string;
  name: string;
  version: string;
  ecosystem: string;
  total: number;
  counts: Record<ReportSeverity, number>;
  maxScore: number | null;
  highestSeverity: ReportSeverity;
  fixedVersions: Set<string>;
  recommendedFixes: string[];
}

export interface ReportSummaryCounts {
  total: number;
  affectedPackages: number;
  bySeverity: Record<ReportSeverity, number>;
  byTool: Record<string, number>;
  detectedByMultipleTools: number;
}

export interface NormalizedReport {
  uuid: string;
  generatedAt: number | string | null;
  targetSource: string;
  targetName: string;
  isUrl: boolean;
  ecosystems: string[];
  languages: ReportLanguageSummary[];
  scannedFiles: string[];
  inputs: Record<string, unknown>;
  summary: ReportSummaryCounts;
  risk: { severity: ReportSeverityOrSafe } & SeverityMeta;
  maxCvss: number;
  vulnerabilities: ReportVulnerability[];
  packages: ReportPackageSummary[];
}

export interface PackageFilter {
  key: string;
  label: string;
}

export interface ReportFilterState {
  tab: ReportTab;
  severity: 'ALL' | ReportSeverity;
  tool: string;
  language: string;
  sort: ReportSort;
  query: string;
  packageFilter: PackageFilter | null;
}

export interface ParsedReference {
  url: string;
  source: string;
  label: string;
  dedupeKey?: string;
}

export interface ToastItem {
  id: number;
  message: string;
  visible: boolean;
}

export type AgentProvider = 'gemini' | 'openai' | 'anthropic';

export interface AgentConfig {
  configured: boolean;
  provider: AgentProvider | null;
  model: string | null;
  api_key_hint: string | null;
  updated_at: number | null;
}

export type AiVerifyPhase =
  | 'queued'
  | 'report'
  | 'source'
  | 'indexing'
  | 'verifying'
  | 'saving';

export type AgentPhase = AiVerifyPhase | 'completed' | 'failed';

export interface AgentJobItem {
  scanner_uuid: string;
  github_url: string;
  provider?: string | null;
  model?: string | null;
  agent_phase: AgentPhase;
  processed_vulns: number;
  total_vulns: number;
  current_vuln_id: string | null;
  percent: number;
  error_message: string | null;
  created_at: number | null;
  completed_at: number | null;
}

export interface AiVerificationQueueItem {
  scanner_uuid: string;
  github_url: string;
  phase: AiVerifyPhase;
  processedVulns: number;
  totalVulns: number;
  currentVulnId: string | null;
  percent: number;
  created_at: number;
}

export interface AiVerifiedReportItem {
  scanner_uuid: string;
  github_url: string;
  totalVulns: number;
  completed_at: number | null;
}

export interface AiFailedItem {
  scanner_uuid: string;
  github_url: string;
  errorMessage: string;
  processedVulns: number;
  totalVulns: number;
  percent: number;
  created_at: number | null;
}

export type AgentImpactStatus = 'affected' | 'needs_review' | 'not_affected';
export type AgentMethod = 'static' | 'llm';

export interface AgentEvidenceItem {
  file: string;
  line: number;
  code: string;
  startLine?: number;
  snippet?: string[];
  status: 'affected' | 'needs_review';
}

export interface AgentImpact {
  status: AgentImpactStatus;
  method: AgentMethod;
  affectedCount: number;
  needsReviewCount: number;
  dependencyChain: string;
  summary: string;
  evidence: AgentEvidenceItem[];
  action: string | null;
}

export interface AiReportVulnerability extends ReportVulnerability {
  impact: AgentImpact;
}

export interface AgentSummaryCounts {
  total: number;
  affected: number;
  not_affected: number;
  needs_review: number;
  staticFiltered: number;
  llmAnalyzed: number;
}

export interface AgentSummary {
  analyzedAt: number;
  elapsedSeconds: number;
  model: string;
  scannedSourceFiles: number;
  counts: AgentSummaryCounts;
}

export interface NormalizedAiReport extends Omit<NormalizedReport, 'vulnerabilities'> {
  agentSummary: AgentSummary;
  vulnerabilities: AiReportVulnerability[];
}
