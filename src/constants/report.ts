import { appConfig } from '../config';
import type { ReportLanguageDef, ReportSeverity, ReportSeverityOrSafe, SeverityMeta } from '../types';

export const REPORT_SEVERITY_ORDER: readonly ReportSeverity[] = [
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
  'UNKNOWN',
];

export const REPORT_SEVERITY_META: Record<ReportSeverityOrSafe, SeverityMeta> = {
  CRITICAL: { label: 'CRITICAL', cls: 'is-critical', dot: 'var(--sev-critical-dot)', color: 'var(--sev-critical)' },
  HIGH: { label: 'HIGH', cls: 'is-high', dot: 'var(--sev-high-dot)', color: 'var(--sev-high)' },
  MEDIUM: { label: 'MEDIUM', cls: 'is-medium', dot: 'var(--sev-medium-dot)', color: 'var(--sev-medium)' },
  LOW: { label: 'LOW', cls: 'is-low', dot: 'var(--sev-low-dot)', color: 'var(--sev-low)' },
  UNKNOWN: { label: 'UNKNOWN', cls: 'is-unknown', dot: 'var(--sev-unknown-dot)', color: 'var(--sev-unknown)' },
  SAFE: { label: 'SAFE', cls: 'is-safe', dot: 'var(--sev-safe-dot)', color: 'var(--sev-safe)' },
};

export const REPORT_TOOL_LABELS: Record<string, string> = {
  'osv-scanner': 'OSV-Scanner',
  grype: 'Grype',
  trivy: 'Trivy',
};

export const REPORT_VENN_SCANNERS = ['osv-scanner', 'grype', 'trivy'] as const;
export type VennScannerId = (typeof REPORT_VENN_SCANNERS)[number];

export const REPORT_TOOL_META: Record<string, { label: string; color: string }> = {
  'osv-scanner': { label: 'OSV-Scanner', color: 'var(--tool-osv)' },
  grype: { label: 'Grype', color: 'var(--tool-grype)' },
  trivy: { label: 'Trivy', color: 'var(--tool-trivy)' },
};

export const REPORT_LANGUAGE_DEFS: readonly ReportLanguageDef[] = [
  { key: 'javascript', label: 'JavaScript', color: '#e5b822', aliases: ['npm', 'yarn', 'pnpm', 'node-pkg', 'node', 'nodejs', 'javascript', 'js', 'typescript', 'ts', 'bun'] },
  { key: 'python', label: 'Python', color: '#3b82c4', aliases: ['pypi', 'python', 'pip', 'pipenv', 'poetry', 'uv', 'python-pkg', 'conda', 'py'] },
  { key: 'go', label: 'Go', color: '#00add8', aliases: ['go', 'golang', 'go-module', 'gomod', 'gobinary', 'go-binary'] },
  { key: 'java', label: 'Java', color: '#d97736', aliases: ['maven', 'java', 'java-archive', 'pom', 'gradle', 'jar', 'sbt', 'jenkins-plugin'] },
  { key: 'rust', label: 'Rust', color: '#d48d63', aliases: ['crates.io', 'rust-crate', 'cargo', 'rust'] },
  { key: 'ruby', label: 'Ruby', color: '#cc3d3d', aliases: ['rubygems', 'gem', 'gemspec', 'bundler', 'ruby'] },
  { key: 'php', label: 'PHP', color: '#7783c9', aliases: ['packagist', 'php-composer', 'composer', 'php'] },
  { key: 'dotnet', label: 'C# / .NET', color: '#5fa463', aliases: ['nuget', 'dotnet', 'dotnet-core', 'csharp', 'c#'] },
  { key: 'dart', label: 'Dart', color: '#00b4ab', aliases: ['pub', 'dart-pub', 'dart', 'flutter'] },
  { key: 'swift', label: 'Swift', color: '#f05138', aliases: ['swift', 'swifturl', 'cocoapods', 'carthage'] },
  { key: 'cpp', label: 'C / C++', color: '#659ad2', aliases: ['conan', 'cpp', 'c++', 'c', 'cmake', 'vcpkg'] },
  { key: 'elixir', label: 'Elixir', color: '#9b72cf', aliases: ['hex', 'mix', 'elixir', 'erlang-otp', 'erlang'] },
  { key: 'r', label: 'R', color: '#276dc3', aliases: ['cran', 'r'] },
  { key: 'haskell', label: 'Haskell', color: '#8f69c4', aliases: ['hackage', 'cabal', 'haskell'] },
  { key: 'kotlin', label: 'Kotlin', color: '#a97bff', aliases: ['kotlin', 'kt'] },
  { key: 'shell', label: 'Shell', color: '#7cc957', aliases: ['shell', 'bash', 'sh', 'zsh', 'powershell'] },
  { key: 'html', label: 'HTML', color: '#e34c26', aliases: ['html'] },
  { key: 'css', label: 'CSS', color: '#7c5ce6', aliases: ['css', 'scss', 'sass', 'less'] },
  { key: 'dockerfile', label: 'Docker', color: '#3899d6', aliases: ['dockerfile', 'docker'] },
  { key: 'actions', label: 'GitHub Actions', color: '#8c95a3', aliases: ['github actions', 'github-action', 'github-actions'] },
];

export const REPORT_PAGE_SIZE: number = appConfig.pagination.reportPageSize;
export const STORAGE_KEY_REPORT_COLS = 'report_col_widths';
