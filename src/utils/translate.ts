import { t } from '../locales';
import { escapeHtml } from './format';

type TranslatorAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface TranslatorInstance {
  translate(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy?: () => void;
}

interface TranslatorDownloadProgressEvent extends Event {
  loaded?: number;
  total?: number;
}

interface TranslatorStatic {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<TranslatorAvailability>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    signal?: AbortSignal;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<TranslatorInstance>;
}

function getTranslatorApi(): TranslatorStatic | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { Translator?: TranslatorStatic }).Translator;
  if (!api || typeof api.create !== 'function' || typeof api.availability !== 'function') {
    return null;
  }
  return api;
}

export function getBuiltInTranslateUnsupportedReason(): string | null {
  if (getTranslatorApi()) return null;
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return t('translate.unsupportedSecureContext');
  }
  return t('translate.unsupportedBrowser');
}

let cachedEnKoTranslator: TranslatorInstance | null = null;
let pendingEnKoPromise: Promise<TranslatorInstance> | null = null;

async function getEnKoTranslator(onDownloadProgress?: (pct: number) => void): Promise<TranslatorInstance> {
  if (cachedEnKoTranslator) return cachedEnKoTranslator;

  const api = getTranslatorApi();
  if (!api) {
    throw new Error(getBuiltInTranslateUnsupportedReason() || t('translate.unsupportedBrowser'));
  }

  const availability = await api.availability({
    sourceLanguage: 'en',
    targetLanguage: 'ko',
  });
  if (availability === 'unavailable') {
    throw new Error(t('translate.pairUnavailable'));
  }

  if (!pendingEnKoPromise) {
    pendingEnKoPromise = api
      .create({
        sourceLanguage: 'en',
        targetLanguage: 'ko',
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (ev) => {
            const pe = ev as TranslatorDownloadProgressEvent;
            const loaded = Number(pe.loaded ?? 0);
            const total = Number(pe.total ?? 1);
            const ratio = total > 0 && total !== 1 ? loaded / total : loaded;
            const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
            onDownloadProgress?.(pct);
          });
        },
      })
      .then((instance) => {
        cachedEnKoTranslator = instance;
        return instance;
      })
      .catch((err) => {
        pendingEnKoPromise = null;
        throw err;
      });
  }

  return pendingEnKoPromise;
}

function isAlreadyKorean(text: string): boolean {
  const letters = text.replace(/[^A-Za-z가-힣]/g, '');
  if (!letters.length) return true;
  const koreanCount = (letters.match(/[가-힣]/g) || []).length;
  return koreanCount / letters.length >= 0.35;
}

function hasTranslatableWords(text: string): boolean {
  return /[A-Za-z]{2,}/.test(text) && !isAlreadyKorean(text);
}

async function translatePlainText(
  translator: TranslatorInstance,
  text: string,
  signal?: AbortSignal
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed || !hasTranslatableWords(trimmed)) return text;
  const translated = await translator.translate(trimmed, signal ? { signal } : undefined);
  const leading = text.match(/^\s*/)?.[0] || '';
  const trailing = text.match(/\s*$/)?.[0] || '';
  return `${leading}${translated.trim()}${trailing}`;
}

async function translateBlockElement(
  translator: TranslatorInstance,
  el: Element,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) return;

  // 순수 텍스트 블록: 직접 번역
  if (el.children.length === 0) {
    const raw = el.textContent || '';
    if (!hasTranslatableWords(raw)) return;
    el.textContent = await translatePlainText(translator, raw, signal);
    return;
  }

  // 인라인 <code>, <a>, <strong>이 섞인 블록: 보호 토큰으로 감싸 문맥 유지 번역, 실패 시 텍스트 노드 단위 폴백
  const tokens: string[] = [];
  let masked = '';

  const buildMasked = async (node: ChildNode): Promise<void> => {
    if (node.nodeType === Node.TEXT_NODE) {
      masked += node.nodeValue || '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const childEl = node as HTMLElement;
    const tag = childEl.tagName.toLowerCase();

    if (tag === 'code') {
      const idx = tokens.push(childEl.outerHTML) - 1;
      masked += `ZXQ${idx}X`;
      return;
    }

    if (tag === 'a') {
      const linkText = (childEl.textContent || '').trim();
      const isIdentifierOrUrl =
        !hasTranslatableWords(linkText) || /^https?:\/\/|^[A-Za-z0-9_./:@#-]+$/.test(linkText);
      if (isIdentifierOrUrl) {
        const idx = tokens.push(childEl.outerHTML) - 1;
        masked += `ZXQ${idx}X`;
      } else {
        const clone = childEl.cloneNode(true) as HTMLElement;
        clone.textContent = await translatePlainText(translator, linkText, signal);
        const idx = tokens.push(clone.outerHTML) - 1;
        masked += `ZXQ${idx}X`;
      }
      return;
    }

    if (tag === 'strong' && childEl.children.length === 0) {
      const rawStrong = childEl.textContent || '';
      const translatedStrong = hasTranslatableWords(rawStrong)
        ? await translatePlainText(translator, rawStrong, signal)
        : rawStrong;
      const idx = tokens.push(`<strong>${escapeHtml(translatedStrong)}</strong>`) - 1;
      masked += `ZXQ${idx}X`;
      return;
    }

    for (const grandChild of Array.from(childEl.childNodes)) {
      await buildMasked(grandChild);
    }
  };

  for (const child of Array.from(el.childNodes)) {
    await buildMasked(child);
  }

  const proseWithoutTokens = masked.replace(/ZXQ\d+X/g, '').trim();
  if (!hasTranslatableWords(proseWithoutTokens)) {
    // <strong>/<a> 내부 번역만 적용된 경우
    if (tokens.length > 0) {
      const re = /ZXQ(\d+)X/g;
      let html = '';
      let lastIdx = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(masked)) !== null) {
        if (m.index > lastIdx) html += escapeHtml(masked.slice(lastIdx, m.index));
        html += tokens[Number(m[1])] ?? '';
        lastIdx = m.index + m[0].length;
      }
      if (lastIdx < masked.length) html += escapeHtml(masked.slice(lastIdx));
      el.innerHTML = html;
    }
    return;
  }

  const translatedMasked = await translator.translate(masked, signal ? { signal } : undefined);
  if (signal?.aborted) return;

  // 모든 보호 토큰이 온전하게 남아 있는지 검증
  const tokenRegex = /zxq\s*(\d+)\s*x/gi;
  const matchedIndices = new Set<number>();
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(translatedMasked)) !== null) {
    const idx = Number(match[1]);
    if (idx >= 0 && idx < tokens.length) matchedIndices.add(idx);
  }

  if (matchedIndices.size === tokens.length) {
    tokenRegex.lastIndex = 0;
    let outHtml = '';
    let lastIdx = 0;
    while ((match = tokenRegex.exec(translatedMasked)) !== null) {
      const idx = Number(match[1]);
      if (idx < 0 || idx >= tokens.length) continue;
      if (match.index > lastIdx) outHtml += escapeHtml(translatedMasked.slice(lastIdx, match.index));
      outHtml += tokens[idx];
      lastIdx = match.index + match[0].length;
    }
    if (lastIdx < translatedMasked.length) {
      outHtml += escapeHtml(translatedMasked.slice(lastIdx));
    }
    el.innerHTML = outHtml;
    return;
  }

  // 폴백: 모델이 토큰을 누락/변형한 경우 <code> 외 텍스트 노드만 개별 번역해 인라인 코드 100% 보존
  const walkAndTranslateTextNodes = async (node: ChildNode): Promise<void> => {
    if (signal?.aborted) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.nodeValue || '';
      if (hasTranslatableWords(val)) {
        node.nodeValue = await translatePlainText(translator, val, signal);
      }
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = (node as HTMLElement).tagName.toLowerCase();
      if (tag === 'code' || tag === 'pre') return;
      for (const child of Array.from(node.childNodes)) {
        await walkAndTranslateTextNodes(child);
      }
    }
  };

  for (const child of Array.from(el.childNodes)) {
    await walkAndTranslateTextNodes(child);
  }
}

export interface TranslatedVulnContent {
  headline: string;
  mdHtml: string;
}

const STORAGE_KEY_TRANSLATE = 'translate';
const LEGACY_STORAGE_KEY_AUTO_TRANSLATE = 'autosca_auto_translate';
const MAX_TRANSLATION_CACHE = 300;
const translatedContentCache = new Map<string, TranslatedVulnContent>();

export function getAutoTranslateEnabled(): boolean {
  try {
    const current = localStorage.getItem(STORAGE_KEY_TRANSLATE);
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY_AUTO_TRANSLATE);
    if (legacy !== null) {
      localStorage.removeItem(LEGACY_STORAGE_KEY_AUTO_TRANSLATE);
      if (current === null) {
        localStorage.setItem(STORAGE_KEY_TRANSLATE, legacy);
        return legacy === '1';
      }
    }
    return current === '1';
  } catch {
    return false;
  }
}

export function setAutoTranslateEnabled(enabled: boolean): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY_AUTO_TRANSLATE);
    localStorage.setItem(STORAGE_KEY_TRANSLATE, enabled ? '1' : '0');
  } catch {
    // ignore storage restriction
  }
}

export function getTranslationCacheKey(headline: string, mdHtml: string): string {
  return `${headline}\u0000${mdHtml}`;
}

export function getCachedTranslation(headline: string, mdHtml: string): TranslatedVulnContent | null {
  const key = getTranslationCacheKey(headline, mdHtml);
  return translatedContentCache.get(key) ?? null;
}

function storeCachedTranslation(key: string, value: TranslatedVulnContent): void {
  if (translatedContentCache.has(key)) {
    translatedContentCache.delete(key);
  } else if (translatedContentCache.size >= MAX_TRANSLATION_CACHE) {
    const oldestKey = translatedContentCache.keys().next().value;
    if (oldestKey !== undefined) translatedContentCache.delete(oldestKey);
  }
  translatedContentCache.set(key, value);
}

export async function translateVulnContent(params: {
  headline: string;
  mdHtml: string;
  signal?: AbortSignal;
  onDownloadProgress?: (pct: number) => void;
}): Promise<TranslatedVulnContent> {
  const { headline, mdHtml, signal, onDownloadProgress } = params;
  const cacheKey = getTranslationCacheKey(headline, mdHtml);
  const existing = translatedContentCache.get(cacheKey);
  if (existing) return existing;

  const translator = await getEnKoTranslator(onDownloadProgress);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const translatedHeadline =
    headline && hasTranslatableWords(headline)
      ? await translatePlainText(translator, headline, signal)
      : headline;

  let translatedMdHtml = mdHtml;
  if (mdHtml) {
    const container = document.createElement('div');
    container.innerHTML = mdHtml;

    // 코드 블록(.cf-md-codeblock)은 건드리지 않고 제목·문단·목록·표 셀만 번역
    const blocks = container.querySelectorAll(
      '.cf-md-h, .cf-md-p, .cf-md-list li, .cf-md-table th, .cf-md-table td'
    );
    for (const block of Array.from(blocks)) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      await translateBlockElement(translator, block, signal);
    }
    translatedMdHtml = container.innerHTML;
  }

  const result: TranslatedVulnContent = {
    headline: translatedHeadline,
    mdHtml: translatedMdHtml,
  };
  storeCachedTranslation(cacheKey, result);
  return result;
}
