import { useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CountBadge } from '../components/CountBadge';
import { CaretRightIcon, ReportDocIcon, TrashIcon } from '../components/Icons';
import { RepoAvatar } from '../components/RepoAvatar';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { formatLocalDateTime, formatRepoName, getHttpStatusHeading } from '../utils/format';

function AiReportsSkeletonList({ count }: { count: number }) {
  const n = Math.max(1, Math.min(8, count));
  return (
    <>
      {Array.from({ length: n }).map((_, idx) => (
        <div key={idx} className="cf-sandbox-row cf-skeleton-row cf-sandbox-row--simple" aria-hidden="true">
          <div className="cf-row-main">
            <span className="cf-skel cf-skel-avatar" />
            <span className="cf-skel cf-skel-text" style={{ width: 180, height: 14 }} />
          </div>
          <div className="cf-row-trailing">
            <span className="cf-skel cf-skel-text cf-skel-time" />
            <div className="cf-row-actions">
              <span className="cf-skel cf-skel-btn" />
              <span className="cf-skel cf-skel-btn" />
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

export function AiReportsPage() {
  const {
    aiCompletedItems,
    agentLoading,
    agentLoaded,
    agentRevealing,
    agentErrorStatus,
    pending,
    loadAgentList,
    removeAiReport,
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
      <div className="cf-status-view cf-view" id="aiReportsStatusView">
        <h1 className="cf-hero-heading">{statusHeading}</h1>
      </div>
    );
  }

  const revealCls = agentRevealing ? ' is-revealing' : '';

  return (
    <div className="cf-list-stack cf-view" id="aiReportsView">
      <section className="cf-sandbox-panel" id="ai-reports-section">
        <div className="cf-sandbox-header">
          <div className="cf-sandbox-title-wrap">
            <span className="cf-sandbox-heading cf-section-crumb">{t('nav.sectionAi')}</span>
            <span className="cf-section-crumb-sep" aria-hidden="true">
              <CaretRightIcon />
            </span>
            <h2 className="cf-sandbox-heading">{t('aiVerify.reportsTitle')}</h2>
            <CountBadge
              id="aiReportsCountBadge"
              value={t('common.countWithItems', { count: aiCompletedItems.length })}
              ready={agentLoaded}
            />
          </div>
        </div>

        <div className="cf-sandbox-list" id="aiReportsListContainer">
          {agentLoading ? (
            <AiReportsSkeletonList count={aiCompletedItems.length || 1} />
          ) : aiCompletedItems.length === 0 ? (
            <div className={`cf-empty-box${revealCls}`}>{t('aiVerify.reportsEmpty')}</div>
          ) : (
            aiCompletedItems.map((item) => {
              const completedAt = formatLocalDateTime(item.completed_at);
              const delLoading = pending.has(`ai-delete:${item.sandbox_uuid}`);

              return (
                <div
                  key={item.sandbox_uuid}
                  className={`cf-sandbox-row cf-sandbox-row--simple${revealCls}`}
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
                    <div className="cf-row-actions">
                      <button
                        type="button"
                        className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon"
                        title={t('sandbox.actions.viewReport')}
                        aria-label={t('sandbox.actions.viewReport')}
                        onClick={() => navigate(`/ai-reports/${encodeURIComponent(item.sandbox_uuid)}`)}
                      >
                        <ReportDocIcon />
                      </button>
                      <button
                        type="button"
                        className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete${delLoading ? ' is-loading' : ''}`}
                        disabled={delLoading}
                        aria-busy={delLoading || undefined}
                        title={t('sandbox.actions.delete')}
                        aria-label={t('sandbox.actions.delete')}
                        onClick={() => void removeAiReport(item.sandbox_uuid)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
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
