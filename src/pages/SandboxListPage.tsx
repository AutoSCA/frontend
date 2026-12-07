import { useLayoutEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CountBadge } from '../components/CountBadge';
import { CaretRightIcon, DownloadIcon, ReportDocIcon, RetryIcon, SparkleIcon, TrashIcon } from '../components/Icons';
import { RepoAvatar } from '../components/RepoAvatar';
import { StatusTextSlot, StepTrack } from '../components/StepTrack';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { SandboxGroup } from '../types';
import { compareSandboxItems, formatLocalDateTime, formatRepoName, getHttpStatusHeading, parseStatus } from '../utils/format';

interface SandboxListPageProps {
  filter: SandboxGroup;
}

function SandboxSkeletonList({
  filter,
  count,
  canDownloadPdf,
}: {
  filter: SandboxGroup;
  count: number;
  canDownloadPdf: boolean;
}) {
  const n = Math.max(1, Math.min(8, count));
  const isCompleted = filter === 'completed';
  const isFailed = filter === 'failed';
  const rowModifier = isCompleted
    ? ' cf-sandbox-row--simple'
    : filter === 'running'
      ? ' cf-sandbox-row--running'
      : '';

  return (
    <>
      {Array.from({ length: n }).map((_, idx) => (
        <div key={idx} className={`cf-sandbox-row cf-skeleton-row${rowModifier}`} aria-hidden="true">
          <div className="cf-row-main">
            <span className="cf-skel cf-skel-avatar" />
            <span className="cf-skel cf-skel-text" style={{ width: 180, height: 14 }} />
          </div>
          {!isCompleted && (
            <div className="cf-row-status-col">
              <div className="cf-status-line">
                <span className="cf-skel cf-skel-text" style={{ width: 140, height: 12 }} />
                <span className="cf-skel cf-skel-text cf-skel-step-count" />
              </div>
              <span className="cf-skel cf-skel-step" />
            </div>
          )}
          {isCompleted ? (
            <div className="cf-row-trailing">
              <span className="cf-skel cf-skel-text cf-skel-time" />
              <div className="cf-row-actions">
                <span className="cf-skel cf-skel-btn" />
                {canDownloadPdf && <span className="cf-skel cf-skel-btn" />}
                <span className="cf-skel cf-skel-btn" />
                {canDownloadPdf && (
                  <>
                    <span className="cf-row-action-sep" aria-hidden="true" />
                    <span className="cf-skel cf-skel-btn" />
                  </>
                )}
              </div>
            </div>
          ) : (
            isFailed && (
              <div className="cf-row-actions">
                <span className="cf-skel cf-skel-btn" />
                <span className="cf-skel cf-skel-btn" />
              </div>
            )
          )}
        </div>
      ))}
    </>
  );
}

export function SandboxListPage({ filter }: SandboxListPageProps) {
  const {
    items,
    aiVerifyingItems,
    sandboxLoading,
    sandboxLoaded,
    sandboxRevealing,
    sandboxErrorStatus,
    pending,
    loadList,
    downloadPdf,
    retrySandbox,
    removeSandbox,
    enqueueAiVerification,
  } = useAppData();
  const { user } = useAuth();
  const canDownloadPdf = Boolean(user);
  const navigate = useNavigate();
  const { locale, messages, t } = useI18n();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    void loadList(true);
  }, [filter, loadList]);

  const filtered = useMemo(
    () =>
      items
        .filter((item) => parseStatus(item.sandbox_status, locale).group === filter)
        .sort((a, b) => compareSandboxItems(a, b, filter)),
    [items, filter, locale]
  );

  const statusHeading = !sandboxLoading ? getHttpStatusHeading(sandboxErrorStatus) : null;
  if (statusHeading) {
    return (
      <div className="cf-status-view cf-view" id="listStatusView">
        <h1 className="cf-hero-heading">{statusHeading}</h1>
      </div>
    );
  }

  const revealCls = sandboxRevealing ? ' is-revealing' : '';

  return (
    <div className="cf-list-stack cf-view" id="listView">
      <section className="cf-sandbox-panel" id="sandbox-section">
        <div className="cf-sandbox-header">
          <div className="cf-sandbox-title-wrap">
            <span className="cf-sandbox-heading cf-section-crumb">{t('nav.sectionSca')}</span>
            <span className="cf-section-crumb-sep" aria-hidden="true">
              <CaretRightIcon />
            </span>
            <h2 className="cf-sandbox-heading" id="listHeading">
              {messages.sandbox.titles[filter]}
            </h2>
            <CountBadge
              id="totalCountBadge"
              value={t('common.countWithItems', { count: filtered.length })}
              ready={sandboxLoaded}
            />
          </div>
        </div>

        <div className="cf-sandbox-list" id="sandboxListContainer">
          {sandboxLoading ? (
            <SandboxSkeletonList filter={filter} count={filtered.length || 1} canDownloadPdf={canDownloadPdf} />
          ) : filtered.length === 0 ? (
            <div className={`cf-empty-box${revealCls}`}>{messages.sandbox.empty[filter]}</div>
          ) : (
            filtered.map((item) => {
              const info = parseStatus(item.sandbox_status, locale);
              const uuid = item.sandbox_uuid || '';
              const url = item.github_url || '';
              const isCompleted = info.group === 'completed';
              const isRunning = info.group === 'running';
              const pdfLoading = pending.has(`pdf:${uuid}`);
              const retryLoading = pending.has(`retry:${uuid}`);
              const delLoading = pending.has(`delete:${uuid}`);
              const aiStarting = pending.has(`ai-start:${uuid}`);
              const aiVerifying =
                aiStarting || aiVerifyingItems.some((entry) => entry.sandbox_uuid === uuid);

              const rowModifier = isCompleted
                ? ' cf-sandbox-row--simple'
                : isRunning
                  ? ' cf-sandbox-row--running'
                  : '';

              const hasActions = info.canPdf || info.canRetry || info.canDelete;
              const completedAt = isCompleted ? formatLocalDateTime(item.completed_at) : null;

              const actionButtons = hasActions ? (
                <div className="cf-row-actions">
                  {info.canPdf && (
                    <>
                      <button
                        type="button"
                        className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon"
                        title={t('sandbox.actions.viewReport')}
                        aria-label={t('sandbox.actions.viewReport')}
                        onClick={() => navigate(`/reports/${encodeURIComponent(uuid)}`)}
                      >
                        <ReportDocIcon />
                      </button>
                      {canDownloadPdf && (
                        <button
                          type="button"
                          className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${pdfLoading ? ' is-loading' : ''}`}
                          disabled={pdfLoading}
                          aria-busy={pdfLoading || undefined}
                          title={t('sandbox.actions.downloadPdf')}
                          aria-label={t('sandbox.actions.downloadPdf')}
                          onClick={() => void downloadPdf(uuid)}
                        >
                          <DownloadIcon />
                        </button>
                      )}
                    </>
                  )}
                  {info.canRetry && (
                    <button
                      type="button"
                      className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${retryLoading ? ' is-loading' : ''}`}
                      disabled={retryLoading}
                      aria-busy={retryLoading || undefined}
                      title={t('sandbox.actions.retry')}
                      aria-label={t('sandbox.actions.retry')}
                      onClick={() => void retrySandbox(uuid)}
                    >
                      <RetryIcon />
                    </button>
                  )}
                  {info.canDelete && (
                    <button
                      type="button"
                      className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete${delLoading ? ' is-loading' : ''}`}
                      disabled={delLoading}
                      aria-busy={delLoading || undefined}
                      title={t('sandbox.actions.delete')}
                      aria-label={t('sandbox.actions.delete')}
                      onClick={() => void removeSandbox(uuid)}
                    >
                      <TrashIcon />
                    </button>
                  )}
                  {info.canPdf && canDownloadPdf && (
                    <>
                      <span className="cf-row-action-sep" aria-hidden="true" />
                      <button
                        type="button"
                        className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-ai${aiVerifying ? ' is-verifying' : ''}`}
                        aria-busy={aiVerifying || undefined}
                        title={t(aiVerifying ? 'sandbox.actions.aiVerifying' : 'sandbox.actions.aiVerify')}
                        aria-label={t(aiVerifying ? 'sandbox.actions.aiVerifying' : 'sandbox.actions.aiVerify')}
                        onClick={() => {
                          if (!aiVerifying) void enqueueAiVerification(uuid, url);
                        }}
                      >
                        <SparkleIcon className="cf-btn-icon" />
                      </button>
                    </>
                  )}
                </div>
              ) : null;

              return (
                <div
                  key={uuid}
                  className={`cf-sandbox-row${rowModifier}${revealCls}`}
                  data-uuid={uuid}
                  data-status={String(item.sandbox_status ?? '')}
                >
                  <div className="cf-row-main">
                    <RepoAvatar url={url} />
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cf-row-repo"
                    >
                      {formatRepoName(url)}
                    </a>
                  </div>

                  {!isCompleted && (
                    <div className="cf-row-status-col">
                      <div className="cf-status-line">
                        <StatusTextSlot info={info} />
                        <span className="cf-step-counter">
                          {(info.group === 'failed' ? info.failedStep ?? 0 : info.step)}/7
                        </span>
                      </div>
                      <StepTrack info={info} />
                    </div>
                  )}

                  {isCompleted ? (
                    <div className="cf-row-trailing">
                      {completedAt && (
                        <time
                          className="cf-row-time"
                          dateTime={completedAt.iso}
                          title={t('report.completedAtTitle', { date: completedAt.full })}
                        >
                          {completedAt.short}
                        </time>
                      )}
                      {actionButtons}
                    </div>
                  ) : (
                    actionButtons
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
