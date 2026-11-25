export type ThemeMode = 'light' | 'dark';

export interface AuthUser {
  email: string;
  name: string;
  role: number;
}

export type SandboxGroup = 'running' | 'completed' | 'failed';

export interface SandboxItem {
  sandbox_uuid: string;
  github_url: string;
  sandbox_status: string | number;
  created_at?: number | string | null;
  completed_at?: number | string | null;
  [key: string]: unknown;
}

export interface StatusInfo {
  code: number;
  group: SandboxGroup;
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
  generatedAt: string | null;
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
