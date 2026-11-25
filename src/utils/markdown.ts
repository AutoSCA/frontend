import { t } from '../locales';
import { escapeHtml } from './format';

const ICON_COPY_13 =
  '<svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32ZM160,208H48V96H160Zm48-48H176V88a8,8,0,0,0-8-8H96V48H208Z"></path></svg>';

interface CodeLangInfo {
  mode: 'code' | 'json' | 'shell' | 'http' | 'diff' | 'yaml' | 'markup';
  label: string;
  hashComment?: boolean;
}

const CODE_LANG_META: Record<string, CodeLangInfo> = {
  js: { mode: 'code', label: 'JavaScript' },
  javascript: { mode: 'code', label: 'JavaScript' },
  mjs: { mode: 'code', label: 'JavaScript' },
  cjs: { mode: 'code', label: 'JavaScript' },
  jsx: { mode: 'code', label: 'JSX' },
  ts: { mode: 'code', label: 'TypeScript' },
  typescript: { mode: 'code', label: 'TypeScript' },
  tsx: { mode: 'code', label: 'TSX' },
  json: { mode: 'json', label: 'JSON' },
  jsonc: { mode: 'json', label: 'JSON' },
  sh: { mode: 'shell', label: 'Shell' },
  bash: { mode: 'shell', label: 'Bash' },
  zsh: { mode: 'shell', label: 'Shell' },
  shell: { mode: 'shell', label: 'Shell' },
  console: { mode: 'shell', label: 'Console' },
  powershell: { mode: 'shell', label: 'PowerShell' },
  http: { mode: 'http', label: 'HTTP' },
  diff: { mode: 'diff', label: 'Diff' },
  patch: { mode: 'diff', label: 'Diff' },
  py: { mode: 'code', label: 'Python', hashComment: true },
  python: { mode: 'code', label: 'Python', hashComment: true },
  rs: { mode: 'code', label: 'Rust' },
  rust: { mode: 'code', label: 'Rust' },
  go: { mode: 'code', label: 'Go' },
  golang: { mode: 'code', label: 'Go' },
  java: { mode: 'code', label: 'Java' },
  kt: { mode: 'code', label: 'Kotlin' },
  kotlin: { mode: 'code', label: 'Kotlin' },
  c: { mode: 'code', label: 'C' },
  cpp: { mode: 'code', label: 'C++' },
  cs: { mode: 'code', label: 'C#' },
  csharp: { mode: 'code', label: 'C#' },
  rb: { mode: 'code', label: 'Ruby', hashComment: true },
  ruby: { mode: 'code', label: 'Ruby', hashComment: true },
  php: { mode: 'code', label: 'PHP' },
  sql: { mode: 'code', label: 'SQL' },
  yml: { mode: 'yaml', label: 'YAML' },
  yaml: { mode: 'yaml', label: 'YAML' },
  toml: { mode: 'yaml', label: 'TOML' },
  html: { mode: 'markup', label: 'HTML' },
  xml: { mode: 'markup', label: 'XML' },
  svg: { mode: 'markup', label: 'SVG' },
};

function formatInlineReportMarkdown(text: string): string {
  const codeTokens: string[] = [];
  const linkTokens: string[] = [];

  let processed = String(text ?? '')
    .replace(/`([^`]+)`/g, (_, code: string) => {
      const idx = codeTokens.push(`<code class="cf-md-code" translate="no">${escapeHtml(code)}</code>`) - 1;
      return `\u0000CODE_${idx}\u0000`;
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) => {
      const cleanLabel = label.replace(/`/g, '');
      const idx =
        linkTokens.push(
          `<a class="cf-md-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanLabel)}</a>`
        ) - 1;
      return `\u0000LINK_${idx}\u0000`;
    });

  processed = escapeHtml(processed)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\u0000LINK_(\d+)\u0000/g, (_, idx: string) => linkTokens[Number(idx)])
    .replace(/\u0000CODE_(\d+)\u0000/g, (_, idx: string) => codeTokens[Number(idx)]);

  return processed;
}

export function detectCodeLanguage(code: string, rawHint: string): CodeLangInfo {
  const hint = String(rawHint || '').trim().toLowerCase().split(/\s+/)[0];
  if (hint && CODE_LANG_META[hint]) return CODE_LANG_META[hint];

  const sample = code.trim();
  if (
    /^(?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+\S+\s+HTTP\/[\d.]+/m.test(sample) ||
    /^HTTP\/[\d.]+\s+\d{3}/m.test(sample)
  ) {
    return { mode: 'http', label: 'HTTP' };
  }
  if (/^@@\s+-\d+/m.test(sample) || (/^\+\+\+\s/m.test(sample) && /^---\s/m.test(sample))) {
    return { mode: 'diff', label: 'Diff' };
  }
  if ((sample.startsWith('{') || sample.startsWith('[')) && /"[^"\n]+"\s*:/.test(sample)) {
    return { mode: 'json', label: 'JSON' };
  }
  if (/^<\/?[a-zA-Z][\w:-]*[\s>]/.test(sample)) {
    return { mode: 'markup', label: sample.startsWith('<?xml') ? 'XML' : 'HTML' };
  }
  if (/^\s*(?:\$\s+)?(?:npm|npx|yarn|pnpm|bun|cargo|pip|pip3|curl|git|go\s+get|go\s+mod|docker)\b/m.test(sample)) {
    return { mode: 'shell', label: 'Shell' };
  }
  if (/^\s*\[[\w.-]+\]\s*$/m.test(sample) && /^\s*[\w.-]+\s*=\s*/m.test(sample)) {
    return { mode: 'yaml', label: 'TOML' };
  }
  if (hint) {
    return { mode: 'code', label: hint.toUpperCase() };
  }
  return { mode: 'code', label: 'Code' };
}

function highlightWithPattern(
  code: string,
  regex: RegExp,
  renderMatch: (m: RegExpExecArray) => string
): string {
  let out = '';
  let lastIndex = 0;
  regex.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(code)) !== null) {
    if (m.index > lastIndex) out += escapeHtml(code.slice(lastIndex, m.index));
    out += renderMatch(m);
    lastIndex = m.index + m[0].length;
    if (m[0].length === 0) regex.lastIndex += 1;
  }
  if (lastIndex < code.length) out += escapeHtml(code.slice(lastIndex));
  return out;
}

export function highlightCodeSyntax(code: string, langInfo: CodeLangInfo): string {
  const mode = langInfo?.mode || 'code';

  if (mode === 'diff') {
    return code
      .split('\n')
      .map((line) => {
        if (/^(?:\+\+\+|---)/.test(line)) return `<span class="cf-hl-line cf-hl-cmt">${escapeHtml(line)}</span>`;
        if (/^@@/.test(line)) return `<span class="cf-hl-line cf-hl-meta">${escapeHtml(line)}</span>`;
        if (line.startsWith('+')) return `<span class="cf-hl-line cf-hl-add">${escapeHtml(line)}</span>`;
        if (line.startsWith('-')) return `<span class="cf-hl-line cf-hl-del">${escapeHtml(line)}</span>`;
        return escapeHtml(line);
      })
      .join('\n');
  }

  if (mode === 'http') {
    const splitIdx = code.indexOf('\n\n');
    const headPart = splitIdx >= 0 ? code.slice(0, splitIdx) : code;
    const bodyPart = splitIdx >= 0 ? code.slice(splitIdx + 2) : '';
    const headHtml = headPart
      .split('\n')
      .map((line) => {
        const reqMatch = line.match(/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)(\s+)(\S+)(\s+)(HTTP\/[\d.]+)$/);
        if (reqMatch) {
          return `<span class="cf-hl-kw">${escapeHtml(reqMatch[1])}</span>${reqMatch[2]}<span class="cf-hl-str">${escapeHtml(reqMatch[3])}</span>${reqMatch[4]}<span class="cf-hl-num">${escapeHtml(reqMatch[5])}</span>`;
        }
        const resMatch = line.match(/^(HTTP\/[\d.]+)(\s+)(\d{3})(.*)$/);
        if (resMatch) {
          return `<span class="cf-hl-num">${escapeHtml(resMatch[1])}</span>${resMatch[2]}<span class="cf-hl-kw">${escapeHtml(resMatch[3])}</span><span class="cf-hl-str">${escapeHtml(resMatch[4])}</span>`;
        }
        const hdrMatch = line.match(/^([A-Za-z0-9-]+)(:)(\s*)(.*)$/);
        if (hdrMatch) {
          return `<span class="cf-hl-prop">${escapeHtml(hdrMatch[1])}</span><span class="cf-hl-punct">:</span>${hdrMatch[3]}<span class="cf-hl-str">${escapeHtml(hdrMatch[4])}</span>`;
        }
        return escapeHtml(line);
      })
      .join('\n');
    if (!bodyPart) return headHtml;
    const bodyLang = detectCodeLanguage(bodyPart, '');
    return `${headHtml}\n\n${highlightCodeSyntax(bodyPart, bodyLang)}`;
  }

  if (mode === 'json') {
    const re =
      /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
    return highlightWithPattern(code, re, (m) => {
      if (m[1]) return `<span class="cf-hl-cmt">${escapeHtml(m[1])}</span>`;
      if (m[2]) return `<span class="cf-hl-prop">${escapeHtml(m[2])}</span>`;
      if (m[3]) return `<span class="cf-hl-str">${escapeHtml(m[3])}</span>`;
      if (m[4]) return `<span class="cf-hl-kw">${escapeHtml(m[4])}</span>`;
      return `<span class="cf-hl-num">${escapeHtml(m[5])}</span>`;
    });
  }

  if (mode === 'markup') {
    const re = /(<!--[\s\S]*?-->)|(<\/?)([a-zA-Z][\w:-]*)|(\/?>)|([a-zA-Z_:][\w:.-]*)(\s*=\s*)("[^"]*"|'[^']*')/g;
    return highlightWithPattern(code, re, (m) => {
      if (m[1]) return `<span class="cf-hl-cmt">${escapeHtml(m[1])}</span>`;
      if (m[2]) return `<span class="cf-hl-punct">${escapeHtml(m[2])}</span><span class="cf-hl-tag">${escapeHtml(m[3])}</span>`;
      if (m[4]) return `<span class="cf-hl-punct">${escapeHtml(m[4])}</span>`;
      return `<span class="cf-hl-prop">${escapeHtml(m[5])}</span><span class="cf-hl-punct">${escapeHtml(m[6])}</span><span class="cf-hl-str">${escapeHtml(m[7])}</span>`;
    });
  }

  if (mode === 'yaml') {
    const re =
      /(#[^\n]*)|^(\s*\[[^\]]+\])|^([ \t-]*)([\w.-]+)(\s*[:=])|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(true|false|null|yes|no)\b|\b(\d+(?:\.\d+)?)\b/gm;
    return highlightWithPattern(code, re, (m) => {
      if (m[1]) return `<span class="cf-hl-cmt">${escapeHtml(m[1])}</span>`;
      if (m[2]) return `<span class="cf-hl-type">${escapeHtml(m[2])}</span>`;
      if (m[4]) return `${escapeHtml(m[3])}<span class="cf-hl-prop">${escapeHtml(m[4])}</span><span class="cf-hl-punct">${escapeHtml(m[5])}</span>`;
      if (m[6]) return `<span class="cf-hl-str">${escapeHtml(m[6])}</span>`;
      if (m[7]) return `<span class="cf-hl-kw">${escapeHtml(m[7])}</span>`;
      return `<span class="cf-hl-num">${escapeHtml(m[8])}</span>`;
    });
  }

  if (mode === 'shell') {
    const re =
      /(#[^\n]*)|^(\s*[$>])(?=\s)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{?[A-Za-z_]\w*\}?)|(--?[a-zA-Z0-9][\w-]*)|\b(npm|npx|yarn|pnpm|bun|cargo|rustup|pip|pip3|python|python3|node|go|git|curl|wget|docker|kubectl|sudo|export|cd|ls|rm|cp|mv|chmod|echo|cat|grep|sed|awk|install|update|upgrade|add|run|build|test)\b|\b(if|then|else|fi|for|do|done|while|in|case|esac|function|return|exit)\b/gm;
    return highlightWithPattern(code, re, (m) => {
      if (m[1]) return `<span class="cf-hl-cmt">${escapeHtml(m[1])}</span>`;
      if (m[2]) return `<span class="cf-hl-punct">${escapeHtml(m[2])}</span>`;
      if (m[3]) return `<span class="cf-hl-str">${escapeHtml(m[3])}</span>`;
      if (m[4]) return `<span class="cf-hl-var">${escapeHtml(m[4])}</span>`;
      if (m[5]) return `<span class="cf-hl-prop">${escapeHtml(m[5])}</span>`;
      if (m[6]) return `<span class="cf-hl-fn">${escapeHtml(m[6])}</span>`;
      return `<span class="cf-hl-kw">${escapeHtml(m[7])}</span>`;
    });
  }

  const cmtPart = langInfo?.hashComment
    ? '(#[^\\n]*|\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)'
    : '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)';
  const re = new RegExp(
    `${cmtPart}|(\`(?:\\\\.|[^\`\\\\])*\`|"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')|(@[a-zA-Z_]\\w*|\\b[a-zA-Z_]\\w*!)|\\b(async|await|break|case|catch|class|const|continue|crate|def|default|defer|delete|do|elif|else|enum|except|export|extends|extern|false|finally|fn|for|from|func|function|go|if|impl|import|in|instanceof|interface|is|lambda|let|loop|match|mod|mut|new|nil|None|not|null|of|or|package|pass|private|protected|pub|public|raise|range|ref|return|select|self|Self|static|struct|super|switch|this|throw|trait|true|True|False|try|type|typeof|undefined|unsafe|use|var|void|where|while|with|yield)\\b|\\b(0x[0-9a-fA-F_]+|\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)\\b|\\b([a-zA-Z_]\\w*)(?=\\s*\\()|\\b(u8|u16|u32|u64|usize|i32|i64|f64|bool|str|[A-Z][A-Za-z0-9_]*)\\b|(\\.)([a-zA-Z_]\\w*)`,
    'g'
  );

  return highlightWithPattern(code, re, (m) => {
    if (m[1]) return `<span class="cf-hl-cmt">${escapeHtml(m[1])}</span>`;
    if (m[2]) return `<span class="cf-hl-str">${escapeHtml(m[2])}</span>`;
    if (m[3]) return `<span class="cf-hl-meta">${escapeHtml(m[3])}</span>`;
    if (m[4]) return `<span class="cf-hl-kw">${escapeHtml(m[4])}</span>`;
    if (m[5]) return `<span class="cf-hl-num">${escapeHtml(m[5])}</span>`;
    if (m[6]) return `<span class="cf-hl-fn">${escapeHtml(m[6])}</span>`;
    if (m[7]) return `<span class="cf-hl-type">${escapeHtml(m[7])}</span>`;
    return `<span class="cf-hl-punct">${escapeHtml(m[8])}</span><span class="cf-hl-prop">${escapeHtml(m[9])}</span>`;
  });
}

function renderCodeBlockHtml(codeLines: string[], rawLang: string): string {
  let start = 0;
  let end = codeLines.length;
  while (start < end && !codeLines[start].trim()) start += 1;
  while (end > start && !codeLines[end - 1].trim()) end -= 1;
  const rawCode = codeLines.slice(start, end).join('\n');
  if (!rawCode) return '';

  const langInfo = detectCodeLanguage(rawCode, rawLang);
  const highlighted = highlightCodeSyntax(rawCode, langInfo);
  const copyTitle = escapeHtml(t('report.drawer.codeCopyTitle'));
  const copyLabel = escapeHtml(t('common.copy'));
  return `
    <div class="cf-md-codeblock" translate="no">
      <div class="cf-md-codehead">
        <span class="cf-md-codelang">${escapeHtml(langInfo.label)}</span>
        <button type="button" class="cf-md-code-copy js-drawer-copy-code" title="${copyTitle}">${ICON_COPY_13}<span>${copyLabel}</span></button>
      </div>
      <pre class="cf-md-pre"><code>${highlighted}</code></pre>
    </div>
  `;
}

export function renderReportMarkdown(description?: string | null, title = ''): string {
  const cleaned = String(description ?? '')
    .replace(/<details[\s\S]*?(?:<\/details>|$)/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<\/?(?:details|summary|h\d|p|div|span|br|hr)[^>]*>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\r\n/g, '\n')
    .trim();

  if (!cleaned) return '';

  const lines = cleaned.split('\n');
  const blocks: string[] = [];
  const normalizedTitle = String(title ?? '').replace(/[`*_#]/g, '').trim().toLowerCase();
  const isTableSep = (line?: string) => /^\s*\|[\s:|-]+\|\s*$/.test(line ?? '');
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => formatInlineReportMarkdown(c.trim()));

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed || /^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const fenceLang = trimmed.slice(3).trim();
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const codeHtml = renderCodeBlockHtml(codeLines, fenceLang);
      if (codeHtml) blocks.push(codeHtml);
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/) || trimmed.match(/^\*\*(\d+\.\s+[^*]+)\*\*$/);
    if (headingMatch) {
      const headingText = headingMatch[1].replace(/\*\*/g, '').trim();
      const plain = headingText.replace(/[`*_]/g, '').trim().toLowerCase();
      i += 1;
      if (
        blocks.length === 0 &&
        normalizedTitle &&
        (plain === normalizedTitle || normalizedTitle.includes(plain) || plain.includes(normalizedTitle))
      ) {
        continue;
      }
      blocks.push(`<div class="cf-md-h">${formatInlineReportMarkdown(headingText)}</div>`);
      continue;
    }

    if (trimmed.startsWith('|') && isTableSep(lines[i + 1])) {
      const headers = splitRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        if (!isTableSep(lines[i])) rows.push(splitRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${headers.map((_, cIdx) => `<td>${r[cIdx] ?? ''}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      blocks.push(`<div class="cf-md-table-wrap"><table class="cf-md-table">${thead}${tbody}</table></div>`);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineReportMarkdown(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
        i += 1;
      }
      blocks.push(`<ul class="cf-md-list">${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineReportMarkdown(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      blocks.push(`<ol class="cf-md-list">${items.join('')}</ol>`);
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(?:---|\*\*\*|___)\s*$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,6}\s+/.test(lines[i].trim()) &&
      !/^\*\*(\d+\.\s+[^*]+)\*\*$/.test(lines[i].trim()) &&
      !(lines[i].trim().startsWith('|') && isTableSep(lines[i + 1])) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim().replace(/^>\s?/, ''));
      i += 1;
    }
    if (para.length > 0) {
      blocks.push(`<p class="cf-md-p">${formatInlineReportMarkdown(para.join(' '))}</p>`);
    }
  }

  return blocks.length > 0 ? `<div class="cf-md">${blocks.join('')}</div>` : '';
}
