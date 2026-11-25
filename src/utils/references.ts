import { t, type Locale } from '../locales';
import type { ParsedReference } from '../types';

export function safeDecodePath(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function parseReferenceMeta(rawUrl: string, locale?: Locale): Omit<ParsedReference, 'url'> {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const segs = u.pathname.split('/').filter(Boolean);

    if (host === 'github.com') {
      if (segs[0] === 'advisories' && segs[1]) {
        return { source: t('report.references.advisory', undefined, locale), label: segs[1], dedupeKey: `ghsa:${segs[1].toUpperCase()}` };
      }
      if (segs.length >= 5 && segs[2] === 'security' && segs[3] === 'advisories') {
        const ghsa = segs[4];
        return { source: t('report.references.advisory', undefined, locale), label: ghsa, dedupeKey: `ghsa:${ghsa.toUpperCase()}` };
      }
      if (segs.length >= 4 && segs[2] === 'commit') {
        return { source: t('report.references.commit', undefined, locale), label: `${segs[0]}/${segs[1]} · ${segs[3].slice(0, 8)}` };
      }
      if (segs.length >= 5 && segs[2] === 'releases' && segs[3] === 'tag') {
        return { source: t('report.references.release', undefined, locale), label: `${segs[0]}/${segs[1]} · ${safeDecodePath(segs[4])}` };
      }
      if (segs.length >= 3 && segs[2] === 'releases') {
        return { source: t('report.references.release', undefined, locale), label: `${segs[0]}/${segs[1]}` };
      }
      if (segs.length >= 4 && segs[2] === 'pull') {
        return { source: t('report.references.pr', undefined, locale), label: `${segs[0]}/${segs[1]} #${segs[3]}` };
      }
      if (segs.length >= 4 && segs[2] === 'issues') {
        return { source: t('report.references.issue', undefined, locale), label: `${segs[0]}/${segs[1]} #${segs[3]}` };
      }
      if (segs.length >= 2) {
        return {
          source: t('report.references.repo', undefined, locale),
          label: `${segs[0]}/${segs[1]}${segs.length > 2 ? `/${safeDecodePath(segs.slice(2).join('/'))}` : ''}`,
        };
      }
    }
    if (host === 'nvd.nist.gov' && segs[0] === 'vuln' && segs[1] === 'detail' && segs[2]) {
      return { source: t('report.references.vulnDb', undefined, locale), label: `NVD · ${segs[2]}` };
    }
    if (host === 'osv.dev' && segs[0] === 'vulnerability' && segs[1]) {
      return { source: t('report.references.vulnDb', undefined, locale), label: `OSV · ${segs[1]}` };
    }
    if ((host === 'pkg.go.dev' && segs[0] === 'vuln' && segs[1]) || (host === 'vuln.go.dev' && segs[0])) {
      const goId = host === 'pkg.go.dev' ? segs[1] : segs[0];
      return { source: t('report.references.vulnDb', undefined, locale), label: `Go · ${goId.replace(/\.json$/i, '')}` };
    }
    if (host === 'rustsec.org' && segs[0] === 'advisories' && segs[1]) {
      return { source: t('report.references.advisory', undefined, locale), label: segs[1].replace(/\.html$/i, '') };
    }
    if (host === 'cve.org' || host === 'cve.mitre.org') {
      const id = u.searchParams.get('id') || u.searchParams.get('name') || segs[segs.length - 1] || rawUrl;
      return { source: t('report.references.vulnDb', undefined, locale), label: `CVE.org · ${id}` };
    }
    const pathLabel = segs.length ? `${host}/${safeDecodePath(segs.join('/'))}` : host;
    return { source: t('report.references.external', undefined, locale), label: pathLabel };
  } catch {
    return { source: t('report.references.external', undefined, locale), label: rawUrl };
  }
}

export function dedupeAndParseReferences(references: string[], maxCount = 5, locale?: Locale): ParsedReference[] {
  const seenUrls = new Set<string>();
  const seenRefKeys = new Set<string>();
  const parsed: ParsedReference[] = [];

  for (const raw of references || []) {
    const url = String(raw || '').trim();
    if (!/^https?:\/\//i.test(url)) continue;
    const norm = url.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    const meta = parseReferenceMeta(url, locale);
    if (meta.dedupeKey) {
      if (seenRefKeys.has(meta.dedupeKey)) continue;
      seenRefKeys.add(meta.dedupeKey);
    }
    parsed.push({ url, ...meta });
    if (parsed.length >= maxCount) break;
  }

  return parsed;
}
