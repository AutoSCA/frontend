import { useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CountBadge } from '../components/CountBadge';
import { CaretRightIcon, RetryIcon, TrashIcon } from '../components/Icons';
import { RepoAvatar } from '../components/RepoAvatar';
import { StatusTextSlot, StepTrack } from '../components/StepTrack';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { StatusInfo } from '../types';
import { formatRepoName, getHttpStatusHeading } from '../utils/format';

function AiFailedSkeletonList({ count }: { count: number }) {
  const n = Math.max(1, Math.min(8, count));
  return (
    <>
      {Array.from({ length: n }).map((_, idx) => (
        <div key={idx} className="cf-sandbox-row cf-skeleton-row" aria-hidden="true">
          <div className="cf-row-main">
            <span className="cf-skel cf-skel-avatar" />
            <span className="cf-skel cf-skel-text" style={{ width: 180, height: 14 }} />
          </div>
          <div className="cf-row-status-col">
            <div className="cf-status-line">
              <span className="cf-skel cf-skel-text" style={{ width: 140, height: 12 }} />
              <span className="cf-skel cf-skel-text cf-skel-step-count" />
            </div>
            <span className="cf-skel cf-skel-step" />
          </div>
          <div className="cf-row-actions">
            <span className="cf-skel cf-skel-btn" />
            <span className="cf-skel cf-skel-btn" />
          </div>
        </div>
      ))}
    </>
  );
}

export function AiFailedPage() {
  const {
    aiFailedItems,
    agentLoading,
    agentLoaded,
    agentRevealing,
    agentErrorStatus,
    pending,
    loadAgentList,
    retryAiFailed,
    removeAiFailed,
  } = useAppData();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { t } = useI18n();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (user) {
      void loadAgentList(true);
    }
  }, [user, loadAgentList]);

  if (!user) return null;

  const statusHeading = !agentLoading ? getHttpStatusHeading(agentErrorStatus) : null;
  if (statusHeading) {
    return (
      <div className="cf-status-view cf-view" id="aiFailedStatusView">
        <h1 className="cf-hero-heading">{statusHeading}</h1>
      </div>
    );
  }

  const revealCls = agentRevealing ? ' is-revealing' : '';

  return (
    <div className="cf-list-stack cf-view" id="aiFailedView">
      <section className="cf-sandbox-panel" id="ai-failed-section">
        <div className="cf-sandbox-header">
          <div className="cf-sandbox-title-wrap">
            <span className="cf-sandbox-heading cf-section-crumb">{t('nav.sectionAi')}</span>
            <span className="cf-section-crumb-sep" aria-hidden="true">
              <CaretRightIcon />
            </span>
            <h2 className="cf-sandbox-heading">{t('aiVerify.failedTitle')}</h2>
            <CountBadge
              id="aiFailedCountBadge"
              value={t('common.countWithItems', { count: aiFailedItems.length })}
              ready={agentLoaded}
            />
          </div>
        </div>

        <div className="cf-sandbox-list" id="aiFailedListContainer">
          {agentLoading ? (
            <AiFailedSkeletonList count={aiFailedItems.length || 1} />
          ) : aiFailedItems.length === 0 ? (
            <div className={`cf-empty-box${revealCls}`}>{t('aiVerify.failedEmpty')}</div>
          ) : (
            aiFailedItems.map((item) => {
              const retryLoading = pending.has(`ai-start:${item.sandbox_uuid}`);
              const delLoading = pending.has(`ai-delete:${item.sandbox_uuid}`);
              const counter =
                item.totalVulns > 0 ? `${item.processedVulns}/${item.totalVulns}` : `${item.percent}%`;
              const info: StatusInfo = {
                code: -1,
                group: 'failed',
                desc: item.errorMessage,
                step: item.processedVulns,
                failedStep: item.processedVulns || 1,
                canPdf: false,
                canRetry: true,
                canDelete: true,
              };

              return (
                <div
                  key={item.sandbox_uuid}
                  className={`cf-sandbox-row${revealCls}`}
                  data-uuid={item.sandbox_uuid}
                >
                  <div className="cf-row-main">
                    <RepoAvatar url={item.github_url} />
                    <a
                      href={item.github_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cf-row-repo"
                    >
                      {formatRepoName(item.github_url)}
                    </a>
                  </div>

                  <div className="cf-row-status-col">
                    <div className="cf-status-line">
                      <StatusTextSlot info={info} />
                      <span className="cf-step-counter">{counter}</span>
                    </div>
                    <StepTrack info={info} percent={item.percent} trackTitle={`${counter} · ${item.errorMessage}`} />
                  </div>

                  <div className="cf-row-actions">
                    <button
                      type="button"
                      className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${retryLoading ? ' is-loading' : ''}`}
                      disabled={retryLoading}
                      aria-busy={retryLoading || undefined}
                      title={t('sandbox.actions.retry')}
                      aria-label={t('sandbox.actions.retry')}
                      onClick={() => void retryAiFailed(item.sandbox_uuid)}
                    >
                      <RetryIcon />
                    </button>
                    <button
                      type="button"
                      className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete${delLoading ? ' is-loading' : ''}`}
                      disabled={delLoading}
                      aria-busy={delLoading || undefined}
                      title={t('sandbox.actions.delete')}
                      aria-label={t('sandbox.actions.delete')}
                      onClick={() => void removeAiFailed(item.sandbox_uuid)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
