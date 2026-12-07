import { useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CountBadge } from '../components/CountBadge';
import { CaretRightIcon } from '../components/Icons';
import { RepoAvatar } from '../components/RepoAvatar';
import { StatusTextSlot, StepTrack } from '../components/StepTrack';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { AiVerificationQueueItem, StatusInfo } from '../types';
import { formatRepoName, getHttpStatusHeading } from '../utils/format';

function AiVerifyingSkeletonList({ count }: { count: number }) {
  const n = Math.max(1, Math.min(8, count));
  return (
    <>
      {Array.from({ length: n }).map((_, idx) => (
        <div key={idx} className="cf-sandbox-row cf-skeleton-row cf-sandbox-row--running" aria-hidden="true">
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
        </div>
      ))}
    </>
  );
}

export function AiVerifyingPage() {
  const {
    aiVerifyingItems,
    agentLoading,
    agentLoaded,
    agentRevealing,
    agentErrorStatus,
    loadAgentList,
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
      <div className="cf-status-view cf-view" id="aiVerifyingStatusView">
        <h1 className="cf-hero-heading">{statusHeading}</h1>
      </div>
    );
  }

  const revealCls = agentRevealing ? ' is-revealing' : '';

  const getPhaseDesc = (item: AiVerificationQueueItem): string => {
    if (item.phase === 'verifying') {
      return item.currentVulnId
        ? t('aiVerify.phases.verifyingItem', { id: item.currentVulnId })
        : t('aiVerify.phases.verifying');
    }
    return t(`aiVerify.phases.${item.phase}`);
  };

  const getStepProgress = (item: AiVerificationQueueItem) => {
    if (item.phase === 'saving') {
      const totalSteps = Math.max(0, item.totalVulns) + 1;
      return {
        currentStep: totalSteps,
        percent: 100,
        counter: `${totalSteps}/${totalSteps}`,
      };
    }

    if (item.phase === 'verifying' && item.totalVulns > 0) {
      const totalSteps = item.totalVulns + 1;
      const currentStep = Math.min(1 + Math.max(0, item.processedVulns), totalSteps);
      return {
        currentStep,
        percent: (currentStep / totalSteps) * 100,
        counter: `${currentStep}/${totalSteps}`,
      };
    }

    // queued / report / source / indexing: LLM 대상 건수 계산 전이므로 카운트 비움 + 바 0%
    return {
      currentStep: 0,
      percent: 0,
      counter: '',
    };
  };

  return (
    <div className="cf-list-stack cf-view" id="aiVerifyingView">
      <section className="cf-sandbox-panel" id="ai-verifying-section">
        <div className="cf-sandbox-header">
          <div className="cf-sandbox-title-wrap">
            <span className="cf-sandbox-heading cf-section-crumb">{t('nav.sectionAi')}</span>
            <span className="cf-section-crumb-sep" aria-hidden="true">
              <CaretRightIcon />
            </span>
            <h2 className="cf-sandbox-heading">{t('aiVerify.title')}</h2>
            <CountBadge
              id="aiVerifyingCountBadge"
              value={t('common.countWithItems', { count: aiVerifyingItems.length })}
              ready={agentLoaded}
            />
          </div>
        </div>

        <div className="cf-sandbox-list" id="aiVerifyingListContainer">
          {agentLoading ? (
            <AiVerifyingSkeletonList count={aiVerifyingItems.length || 1} />
          ) : aiVerifyingItems.length === 0 ? (
            <div className={`cf-empty-box${revealCls}`}>{t('aiVerify.empty')}</div>
          ) : (
            aiVerifyingItems.map((item) => {
              const desc = getPhaseDesc(item);
              const progress = getStepProgress(item);
              const info: StatusInfo = {
                code: progress.currentStep,
                group: 'running',
                desc,
                step: progress.currentStep,
                failedStep: null,
                canPdf: false,
                canDelete: false,
              };

              return (
                <div
                  key={item.sandbox_uuid}
                  className={`cf-sandbox-row cf-sandbox-row--running${revealCls}`}
                  data-uuid={item.sandbox_uuid}
                  data-phase={item.phase}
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
                      {progress.counter && <span className="cf-step-counter">{progress.counter}</span>}
                    </div>
                    <StepTrack
                      info={info}
                      percent={progress.percent}
                      trackTitle={
                        progress.counter
                          ? `${progress.counter} · ${desc.replace(/\.{3}$/, '')}`
                          : desc.replace(/\.{3}$/, '')
                      }
                    />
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
