import { useEffect, useLayoutEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CountBadge } from '../components/CountBadge';
import { CaretRightIcon, DownloadIcon, ReportDocIcon, TrashIcon } from '../components/Icons';
import { PaginationBar } from '../components/PaginationBar';
import { RepoAvatar } from '../components/RepoAvatar';
import { LIST_PAGE_SIZE } from '../constants/api';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { formatLocalDateTime, formatRepoName, getHttpStatusHeading } from '../utils/format';

function AiReportsSkeletonList({ count }: { count: number }) {
  const n = Math.max(1, Math.min(8, count));
  return (
    <>
      {Array.from({ length: n }).map((_, idx) => (
        <div key={idx} className="cf-scanner-row cf-skeleton-row cf-scanner-row--simple" aria-hidden="true">
          <div className="cf-row-main">
            <span className="cf-skel cf-skel-avatar" />
            <span className="cf-skel cf-skel-text" style={{ width: 180, height: 14 }} />
          </div>
          <div className="cf-row-trailing">
            <span className="cf-skel cf-skel-text cf-skel-time" />
            <div className="cf-row-actions">
              <span className="cf-skel cf-skel-btn" />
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
    agentPagination,
    agentCounts,
    agentLoading,
    agentLoaded,
    agentRevealing,
    agentErrorStatus,
    pending,
    loadAgentList,
    downloadAiPdf,
    removeAiReport,
  } = useAppData();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (user) {
      void loadAgentList({ status: 'completed', page, limit: LIST_PAGE_SIZE, showLoading: true });
    }
  }, [user, page, loadAgentList]);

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
      <section className="cf-scanner-panel" id="ai-reports-section">
        <div className="cf-scanner-header">
          <div className="cf-scanner-title-wrap">
            <span className="cf-scanner-heading cf-section-crumb">{t('nav.sectionAi')}</span>
            <span className="cf-section-crumb-sep" aria-hidden="true">
              <CaretRightIcon />
            </span>
            <h2 className="cf-scanner-heading">{t('aiVerify.reportsTitle')}</h2>
            <CountBadge
              id="aiReportsCountBadge"
              value={t('common.countWithItems', { count: agentCounts.completed })}
              ready={agentLoaded}
            />
          </div>
        </div>

        <div className="cf-scanner-list" id="aiReportsListContainer">
          {agentLoading ? (
            <AiReportsSkeletonList count={aiCompletedItems.length || 1} />
          ) : aiCompletedItems.length === 0 ? (
            <div className={`cf-empty-box${revealCls}`}>{t('aiVerify.reportsEmpty')}</div>
          ) : (
            aiCompletedItems.map((item) => {
              const completedAt = formatLocalDateTime(item.completed_at);
              const pdfLoading = pending.has(`ai-pdf:${item.scanner_uuid}`);
              const delLoading = pending.has(`ai-delete:${item.scanner_uuid}`);

              return (
                <div
                  key={item.scanner_uuid}
                  className={`cf-scanner-row cf-scanner-row--simple${revealCls}`}
                  data-uuid={item.scanner_uuid}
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
                        title={t('scanner.actions.viewReport')}
                        aria-label={t('scanner.actions.viewReport')}
                        onClick={() => navigate(`/ai-reports/${encodeURIComponent(item.scanner_uuid)}`)}
                      >
                        <ReportDocIcon />
                      </button>
                      <button
                        type="button"
                        className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${pdfLoading ? ' is-loading' : ''}`}
                        disabled={pdfLoading}
                        aria-busy={pdfLoading || undefined}
                        title={t('scanner.actions.downloadPdf')}
                        aria-label={t('scanner.actions.downloadPdf')}
                        onClick={() => void downloadAiPdf(item.scanner_uuid)}
                      >
                        <DownloadIcon />
                      </button>
                      <button
                        type="button"
                        className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete${delLoading ? ' is-loading' : ''}`}
                        disabled={delLoading}
                        aria-busy={delLoading || undefined}
                        title={t('scanner.actions.delete')}
                        aria-label={t('scanner.actions.delete')}
                        onClick={() => void removeAiReport(item.scanner_uuid)}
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

        <PaginationBar
          pagination={agentPagination}
          disabled={agentLoading}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}
