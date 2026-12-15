import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { formatCweDisplay } from '../../constants/cwe';
import { REPORT_SEVERITY_META, REPORT_TOOL_LABELS, REPORT_TOOL_META } from '../../constants/report';
import { useI18n } from '../../context/I18nContext';
import { useToast } from '../../context/ToastContext';
import type { AgentImpact, AiReportVulnerability, ReportVulnerability } from '../../types';
import { pickRecommendedFixes } from '../../utils/format';
import {
  detectCodeLanguage,
  formatInlineReportMarkdown,
  highlightCodeSyntax,
  renderReportMarkdown,
} from '../../utils/markdown';
import { dedupeAndParseReferences } from '../../utils/references';
import { resolveReportLanguage } from '../../utils/report';
import {
  getAutoTranslateEnabled,
  getBuiltInTranslateUnsupportedReason,
  getCachedTranslation,
  getTranslationCacheKey,
  setAutoTranslateEnabled,
  translateVulnContent,
} from '../../utils/translate';
import { CaretDownIcon, CaretUpIcon, CloseIcon, ExternalIcon, TranslateIcon } from '../Icons';
import { VersionInline } from './VersionInline';

const DRAWER_FADE_MS = 250;
const AUTO_TRANSLATE_DEBOUNCE_MS = 160;

interface VulnDetailDrawerProps {
  vuln: ReportVulnerability | AiReportVulnerability | null;
  index: number;
  total: number;
  onClose: () => void;
  onStep: (delta: -1 | 1) => void;
}

export function VulnDetailDrawer({ vuln, index, total, onClose, onStep }: VulnDetailDrawerProps) {
  const { showToast } = useToast();
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(Boolean(vuln));
  const [visible, setVisible] = useState(false);
  const [displayVuln, setDisplayVuln] = useState<
    ReportVulnerability | AiReportVulnerability | null
  >(vuln);
  const [autoTranslate, setAutoTranslate] = useState<boolean>(getAutoTranslateEnabled);
  const [translating, setTranslating] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [translatedCacheVersion, setTranslatedCacheVersion] = useState(0);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const copyTimersRef = useRef<WeakMap<Element, number>>(new WeakMap());
  const translateAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const manualStartedKeyRef = useRef<string | null>(null);
  const isOpen = Boolean(vuln);

  const cancelPendingTranslation = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    setTranslating(false);
    setDownloadPct(null);
  }, []);

  useEffect(() => {
    if (vuln) {
      // 뒤쪽 리스트 행에 포커스 테두리가 남지 않도록 해제
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && activeEl.closest?.('.cf-vuln-tr')) {
        activeEl.blur();
      }

      setDisplayVuln(vuln);
      setMounted(true);
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      return;
    }

    cancelPendingTranslation();
    setVisible(false);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setDisplayVuln(null);
    }, DRAWER_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [vuln, cancelPendingTranslation]);

  useEffect(() => {
    return () => cancelPendingTranslation();
  }, [cancelPendingTranslation]);

  // DOM이 닫힌 상태(opacity: 0, translateX(100%))로 커밋된 뒤 한 프레임 뒤에 is-open을 붙여 슬라이드 전환 보장
  useEffect(() => {
    if (!mounted || !isOpen) return;
    const backdrop = backdropRef.current;
    if (backdrop) void backdrop.getBoundingClientRect();
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setVisible(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [mounted, isOpen]);

  useEffect(() => {
    if (!vuln) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        onStep(-1);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        onStep(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [vuln, onClose, onStep]);

  const active = vuln || displayVuln;

  const { headlineText, mdHtml, parsedRefs } = useMemo(() => {
    if (!active) return { headlineText: '', mdHtml: '', parsedRefs: [] };
    const rawTitle = String(active.title || '').trim();
    const rawDesc = String(active.description || '').trim();
    const isShortPlainDesc =
      !rawTitle &&
      rawDesc.length > 0 &&
      rawDesc.length <= 240 &&
      !/[\r\n]/.test(rawDesc) &&
      !/[`#*]/.test(rawDesc);
    const headline = rawTitle || (isShortPlainDesc ? rawDesc : '');
    const bodyDescSource = isShortPlainDesc ? '' : rawDesc;
    return {
      headlineText: headline,
      mdHtml: bodyDescSource ? renderReportMarkdown(bodyDescSource, headline) : '',
      parsedRefs: dedupeAndParseReferences(active.references, 5, locale),
    };
  }, [active, locale]);

  const canTranslate = Boolean(headlineText || mdHtml);
  const contentCacheKey = useMemo(
    () => (canTranslate ? getTranslationCacheKey(headlineText, mdHtml) : ''),
    [canTranslate, headlineText, mdHtml]
  );

  const cachedTranslation = useMemo(() => {
    void translatedCacheVersion;
    return canTranslate ? getCachedTranslation(headlineText, mdHtml) : null;
  }, [canTranslate, headlineText, mdHtml, translatedCacheVersion]);

  const showingTranslated = autoTranslate && Boolean(cachedTranslation);
  const displayedHeadline = showingTranslated && cachedTranslation ? cachedTranslation.headline : headlineText;
  const displayedMdHtml = showingTranslated && cachedTranslation ? cachedTranslation.mdHtml : mdHtml;

  const startTranslation = useCallback(
    async (targetHeadline: string, targetMdHtml: string, isUserGesture: boolean) => {
      const unsupportedReason = getBuiltInTranslateUnsupportedReason();
      if (unsupportedReason) {
        setAutoTranslate(false);
        setAutoTranslateEnabled(false);
        if (isUserGesture) showToast(unsupportedReason);
        return;
      }

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      translateAbortRef.current?.abort();
      const controller = new AbortController();
      translateAbortRef.current = controller;
      setTranslating(true);
      setDownloadPct(null);

      try {
        await translateVulnContent({
          headline: targetHeadline,
          mdHtml: targetMdHtml,
          signal: controller.signal,
          onDownloadProgress: (pct) => {
            if (!controller.signal.aborted) setDownloadPct(pct);
          },
        });
        if (controller.signal.aborted) return;
        setTranslatedCacheVersion((v) => v + 1);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!isUserGesture && err instanceof DOMException && err.name === 'NotAllowedError') {
          setAutoTranslate(false);
          setAutoTranslateEnabled(false);
          showToast(t('report.drawer.translate.preparePackToast'));
          return;
        }
        if (isUserGesture) {
          setAutoTranslate(false);
          setAutoTranslateEnabled(false);
        }
        showToast(err instanceof Error ? err.message : t('report.drawer.translate.errorFallback'));
      } finally {
        if (translateAbortRef.current === controller) {
          translateAbortRef.current = null;
          setTranslating(false);
          setDownloadPct(null);
        }
      }
    },
    [showToast, t]
  );

  // 자동 번역이 활성화된 상태에서 취약점 항목을 열거나 이동하면 자동으로 번역 실행
  useEffect(() => {
    if (!vuln || !autoTranslate || !canTranslate) {
      cancelPendingTranslation();
      return;
    }

    // 버튼 클릭으로 이미 시작한 항목이면 중복 실행 방지
    if (manualStartedKeyRef.current === contentCacheKey) {
      manualStartedKeyRef.current = null;
      return;
    }

    // 이미 캐시되어 있으면 즉시 표시되므로 별도 요청 불필요
    if (getCachedTranslation(headlineText, mdHtml)) {
      cancelPendingTranslation();
      return;
    }

    // 키보드 길게 누르기(↑/↓) 중 불필요한 번역 요청을 막기 위해 짧게 디바운스
    cancelPendingTranslation();
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void startTranslation(headlineText, mdHtml, false);
    }, AUTO_TRANSLATE_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [vuln, autoTranslate, canTranslate, contentCacheKey, headlineText, mdHtml, cancelPendingTranslation, startTranslation]);

  const handleToggleTranslate = () => {
    if (!active || !canTranslate) return;

    // 자동 번역 끄기 (번역 중이더라도 즉시 취소하고 원문으로 복귀)
    if (autoTranslate) {
      manualStartedKeyRef.current = null;
      cancelPendingTranslation();
      setAutoTranslate(false);
      setAutoTranslateEnabled(false);
      return;
    }

    const unsupportedReason = getBuiltInTranslateUnsupportedReason();
    if (unsupportedReason) {
      showToast(unsupportedReason);
      return;
    }

    setAutoTranslate(true);
    setAutoTranslateEnabled(true);

    // 캐시가 없으면 클릭(User Gesture) 컨텍스트 안에서 즉시 번역 시작 (첫 언어팩 다운로드 허용)
    if (!getCachedTranslation(headlineText, mdHtml)) {
      manualStartedKeyRef.current = contentCacheKey;
      void startTranslation(headlineText, mdHtml, true);
    }
  };

  if (!mounted || !active) return null;

  const sevMeta = REPORT_SEVERITY_META[active.severity] || REPORT_SEVERITY_META.UNKNOWN;
  const recommended = pickRecommendedFixes(active.fixedVersions, active.package.version, locale);
  const fixList = recommended.length
    ? recommended
    : active.fixedVersions.length
      ? [t('report.version.orAbove', { version: active.fixedVersions[0] })]
      : [];

  const rawEco = String(active.package?.ecosystem || '').trim();
  const langInfo = rawEco ? resolveReportLanguage(rawEco, locale) : null;
  const impact: AgentImpact | undefined = (active as Partial<AiReportVulnerability>).impact;
  const rawChain = String(impact?.dependencyChain || '').trim();
  const chainParts = rawChain
    ? rawChain
        .split(/\s*->\s*/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const handleBodyClick = async (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const copyCodeBtn = target.closest('.js-drawer-copy-code');
    if (!copyCodeBtn) return;

    const codeEl = copyCodeBtn.closest('.cf-md-codeblock')?.querySelector('code');
    const text = codeEl?.textContent || '';
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      const labelEl = copyCodeBtn.querySelector('span');
      if (labelEl) {
        labelEl.textContent = t('common.copied');
        const prevTimer = copyTimersRef.current.get(copyCodeBtn);
        if (prevTimer) window.clearTimeout(prevTimer);
        const nextTimer = window.setTimeout(() => {
          labelEl.textContent = t('common.copy');
        }, 1400);
        copyTimersRef.current.set(copyCodeBtn, nextTimer);
      }
      showToast(t('report.drawer.copySuccess'));
    } catch {
      showToast(t('report.drawer.copyFailed'));
    }
  };

  return createPortal(
    <div
      ref={backdropRef}
      className={`cf-modal-backdrop${visible ? ' is-open' : ''}`}
      id="vulnDetailModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cf-modal-card cf-vuln-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vulnDrawerTitle"
      >
        <div className="cf-modal-header">
          <div className="cf-vuln-drawer-head">
            <h3 className="cf-modal-title cf-vuln-drawer-id" id="vulnDrawerTitle">
              {active.id}
            </h3>
            <span id="vulnDrawerBadge">
              <span className="cf-drawer-head-sep" aria-hidden="true" />
              <span className="cf-drawer-sev-inline">
                <span className={`cf-vt-sev-label ${sevMeta.cls}`}>{sevMeta.label}</span>
                {active.cvssScore != null && (
                  <span className="cf-vt-cvss">{Number(active.cvssScore).toFixed(1)}</span>
                )}
              </span>
            </span>
          </div>

          <div className="cf-vuln-drawer-nav">
            <span className="cf-vuln-drawer-pos" id="vulnDrawerPos">
              {index >= 0 && total > 0 ? `${index + 1} / ${total}` : ''}
            </span>
            <button
              type="button"
              className="cf-modal-close cf-drawer-step-btn"
              id="vulnDrawerPrevBtn"
              title={t('report.drawer.prevVulnTitle')}
              disabled={index <= 0}
              onClick={() => onStep(-1)}
            >
              <CaretUpIcon />
            </button>
            <button
              type="button"
              className="cf-modal-close cf-drawer-step-btn"
              id="vulnDrawerNextBtn"
              title={t('report.drawer.nextVulnTitle')}
              disabled={index < 0 || index >= total - 1}
              onClick={() => onStep(1)}
            >
              <CaretDownIcon />
            </button>
            <span className="cf-drawer-nav-sep" aria-hidden="true" />
            {canTranslate && (
              <button
                type="button"
                className={`cf-modal-close cf-drawer-translate-btn${autoTranslate ? ' is-active' : ''}${
                  translating ? ' is-loading' : ''
                }`}
                id="vulnDrawerTranslateBtn"
                title={
                  translating
                    ? downloadPct !== null && downloadPct < 100
                      ? t('report.drawer.translate.downloading', { pct: downloadPct })
                      : t('report.drawer.translate.translating')
                    : autoTranslate
                      ? t('report.drawer.translate.autoOnTitle')
                      : t('report.drawer.translate.autoOffTitle')
                }
                aria-pressed={autoTranslate}
                aria-busy={translating || undefined}
                onClick={handleToggleTranslate}
              >
                <TranslateIcon />
              </button>
            )}
            <button
              type="button"
              className="cf-modal-close"
              id="closeVulnDetailBtn"
              title={t('report.drawer.closeTitle')}
              aria-label={t('common.close')}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        <div
          ref={bodyRef}
          className="cf-modal-body cf-vuln-drawer-body"
          id="vulnDrawerBody"
          onClick={handleBodyClick}
        >
          {displayedHeadline && (
            <div
              key={`hl-${active._key}-${showingTranslated ? 'ko' : 'en'}`}
              className={`cf-drawer-headline${showingTranslated ? ' is-translated-fade' : ''}`}
              lang={showingTranslated ? 'ko' : 'en'}
            >
              {displayedHeadline}
            </div>
          )}

          <dl className="cf-drawer-props">
            <div className="cf-drawer-prop-row">
              <dt>{t('report.drawer.props.package')}</dt>
              <dd>
                <span className="cf-drawer-pkg-name">{active.package.name}</span>
              </dd>
            </div>

            <div className="cf-drawer-prop-row">
              <dt>{t('report.drawer.props.version')}</dt>
              <dd>
                <div className="cf-drawer-ver-line">
                  <div className="cf-vt-ver">
                    {fixList.length > 0 ? (
                      fixList.map((f, idx) =>
                        idx === 0 ? (
                          <VersionInline key={f} currentVer={active.package.version} fixText={f} />
                        ) : (
                          <span key={f} className="cf-drawer-alt-fix">
                            {t('report.version.altFix', { fix: f })}
                          </span>
                        )
                      )
                    ) : (
                      <VersionInline currentVer={active.package.version} fixText="" />
                    )}
                  </div>
                </div>
              </dd>
            </div>

            {chainParts.length > 0 && (
              <div className="cf-drawer-prop-row">
                <dt>{t('aiVerify.detail.drawer.chainLabel')}</dt>
                <dd>
                  <div className="cf-drawer-chain-list">
                    {chainParts.map((part, idx) => (
                      <Fragment key={`${part}-${idx}`}>
                        {idx > 0 && (
                          <span className="cf-drawer-chain-arrow" aria-hidden="true">
                            →
                          </span>
                        )}
                        <span
                          className={`cf-drawer-chain-node${
                            chainParts.length > 1 && idx === chainParts.length - 1 ? ' is-leaf' : ''
                          }`}
                        >
                          {part}
                        </span>
                      </Fragment>
                    ))}
                  </div>
                </dd>
              </div>
            )}

            {langInfo && (
              <div className="cf-drawer-prop-row">
                <dt>{t('report.drawer.props.language')}</dt>
                <dd>
                  <span
                    className="cf-drawer-scanner-item"
                    title={rawEco ? `${langInfo.label} (${rawEco})` : langInfo.label}
                  >
                    <span
                      className="cf-drawer-lang-dot"
                      style={{ background: langInfo.color }}
                      aria-hidden="true"
                    />
                    <span>{langInfo.label}</span>
                  </span>
                </dd>
              </div>
            )}

            {active.files.length > 0 && (
              <div className="cf-drawer-prop-row">
                <dt>{t('report.drawer.props.files')}</dt>
                <dd>
                  <div className="cf-drawer-files">
                    {active.files.map((f) => (
                      <span key={f} className="cf-drawer-file-path">
                        {f}
                      </span>
                    ))}
                  </div>
                </dd>
              </div>
            )}

            {active.cwes.length > 0 && (
              <div className="cf-drawer-prop-row">
                <dt>{t('report.drawer.props.cwe')}</dt>
                <dd>
                  <div className="cf-drawer-cwe-list">
                    {active.cwes.map((cwe, idx) => {
                      const info = formatCweDisplay(cwe, locale);
                      return (
                        <Fragment key={`${cwe}-${idx}`}>
                          {idx > 0 && (
                            <span className="cf-drawer-inline-dot" aria-hidden="true">
                              ·
                            </span>
                          )}
                          {info.href ? (
                            <a
                              className="cf-drawer-cwe-link"
                              href={info.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={info.title}
                            >
                              {info.text}
                            </a>
                          ) : (
                            <span className="cf-drawer-cwe-link" title={info.title}>
                              {info.text}
                            </span>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                </dd>
              </div>
            )}

            {active.publishedAt && (
              <div className="cf-drawer-prop-row">
                <dt>{t('report.drawer.props.publishedAt')}</dt>
                <dd>
                  <span className="cf-drawer-date">{String(active.publishedAt).slice(0, 10)}</span>
                </dd>
              </div>
            )}

            <div className="cf-drawer-prop-row">
              <dt>{t('report.drawer.props.detection')}</dt>
              <dd>
                {active.detectedBy.length > 0 ? (
                  <div className="cf-drawer-scanners">
                    {active.detectedBy.map((t) => {
                      const meta = REPORT_TOOL_META[t];
                      const color = meta?.color || 'var(--kumo-subtle)';
                      const label = meta?.label || REPORT_TOOL_LABELS[t] || t;
                      return (
                        <span key={t} className="cf-drawer-scanner-item">
                          <span
                            className="cf-drawer-lang-dot"
                            style={{ background: color }}
                            aria-hidden="true"
                          />
                          <span>{label}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <span className="cf-subtle-meta">-</span>
                )}
              </dd>
            </div>
          </dl>

          {impact && (
            <section className="cf-drawer-section cf-drawer-ai-section">
              <div className="cf-drawer-section-title">
                {t('aiVerify.detail.drawer.sectionImpact')}
              </div>

              <div className="cf-md">
                {impact.summary && (
                  <>
                    <div className="cf-md-h">{t('aiVerify.detail.drawer.summaryLabel')}</div>
                    <p
                      className="cf-md-p"
                      dangerouslySetInnerHTML={{
                        __html: formatInlineReportMarkdown(impact.summary),
                      }}
                    />
                  </>
                )}

                {impact.action && (
                  <>
                    <div className="cf-md-h">{t('aiVerify.detail.drawer.actionLabel')}</div>
                    <p
                      className="cf-md-p"
                      dangerouslySetInnerHTML={{
                        __html: formatInlineReportMarkdown(impact.action),
                      }}
                    />
                  </>
                )}

                {impact.evidence.length > 0 && (
                  <div className="cf-ai-ev-groups">
                    {(['affected', 'needs_review'] as const).map((groupStatus) => {
                        const groupItems = impact.evidence.filter(
                          (ev) => ev.status === groupStatus
                        );
                        if (groupItems.length === 0) return null;
                        const isAffected = groupStatus === 'affected';
                        return (
                          <div key={groupStatus} className="cf-ai-ev-group">
                            <div className="cf-md-h cf-ai-ev-group-heading">
                              {t(
                                isAffected
                                  ? 'aiVerify.detail.table.statusAffected'
                                  : 'aiVerify.detail.table.statusNeedsReview'
                              )}
                            </div>
                            <div className="cf-ai-code-list">
                              {groupItems.map((ev, idx) => {
                                const ext = ev.file.includes('.')
                                  ? ev.file.slice(ev.file.lastIndexOf('.') + 1)
                                  : '';
                                const hasSnippet = Boolean(ev.snippet && ev.snippet.length > 0);
                                const snippetLines = hasSnippet
                                  ? ev.snippet!
                                  : ev.code
                                    ? [ev.code]
                                    : [];
                                const startLine =
                                  hasSnippet && ev.startLine && ev.startLine > 0
                                    ? ev.startLine
                                    : ev.line;
                                const langInfo =
                                  snippetLines.length > 0
                                    ? detectCodeLanguage(snippetLines.join('\n'), ext)
                                    : null;
                                return (
                                  <div
                                    key={`${ev.file}:${ev.line}:${idx}`}
                                    className="cf-md-codeblock cf-ai-codeblock"
                                    translate="no"
                                  >
                                    <div className="cf-md-codehead cf-ai-codehead">
                                      <span className="cf-ai-codefile" title={ev.file}>
                                        {ev.file}
                                      </span>
                                      {langInfo && (
                                        <span className="cf-ai-codelang">{langInfo.label}</span>
                                      )}
                                    </div>
                                    {snippetLines.length > 0 && langInfo && (
                                      <div className="cf-ai-codebody">
                                        <div className="cf-ai-code-lines">
                                          {snippetLines.map((lineText, lineIdx) => {
                                            const lineNum = startLine + lineIdx;
                                            const isTarget =
                                              snippetLines.length > 1 && lineNum === ev.line;
                                            const rowHtml = lineText
                                              ? highlightCodeSyntax(lineText, langInfo)
                                              : '';
                                            return (
                                              <div
                                                key={lineNum}
                                                className={`cf-ai-code-row${isTarget ? ` is-target is-${ev.status}` : ''}`}
                                              >
                                                <span className="cf-ai-codeline">{lineNum}</span>
                                                <pre className="cf-md-pre cf-ai-codepre">
                                                  {rowHtml ? (
                                                    <code
                                                      dangerouslySetInnerHTML={{ __html: rowHtml }}
                                                    />
                                                  ) : (
                                                    <code>{' '}</code>
                                                  )}
                                                </pre>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </section>
          )}

          {displayedMdHtml && (
            <section className="cf-drawer-section">
              <div className="cf-drawer-section-title">{t('report.drawer.sectionDesc')}</div>
              <div
                key={`desc-${active._key}-${showingTranslated ? 'ko' : 'en'}`}
                className={`cf-drawer-desc${showingTranslated ? ' is-translated-fade' : ''}`}
                lang={showingTranslated ? 'ko' : 'en'}
                dangerouslySetInnerHTML={{ __html: displayedMdHtml }}
              />
            </section>
          )}

          {parsedRefs.length > 0 && (
            <section className="cf-drawer-section">
              <div className="cf-drawer-section-title">{t('report.drawer.sectionRefs')}</div>
              <div className="cf-ref-table">
                <div className="cf-ref-thead" role="row">
                  <span>{t('report.drawer.refColSource')}</span>
                  <span>{t('report.drawer.refColLink')}</span>
                  <span />
                </div>
                <div className="cf-ref-tbody">
                  {parsedRefs.map((ref) => (
                    <a
                      key={ref.url}
                      className="cf-ref-tr"
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={ref.url}
                    >
                      <span className="cf-ref-source">{ref.source}</span>
                      <span className="cf-ref-label">{ref.label}</span>
                      <span className="cf-ref-ext" aria-hidden="true">
                        <ExternalIcon />
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
