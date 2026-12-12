import { useEffect, useLayoutEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CountBadge } from '../components/CountBadge';
import { EditIcon, PlayIcon, PlusIcon, ScheduleClockIcon, TrashIcon } from '../components/Icons';
import { PaginationBar } from '../components/PaginationBar';
import { RepoAvatar } from '../components/RepoAvatar';
import { SchedulerDrawer } from '../components/SchedulerDrawer';
import { LIST_PAGE_SIZE } from '../constants/api';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import type { SchedulerItem } from '../types';
import { formatRepoName, formatScheduleTime, getHttpStatusHeading } from '../utils/format';

function SchedulerSkeletonList({ count }: { count: number }) {
  const n = Math.max(1, Math.min(8, count));
  return (
    <>
      {Array.from({ length: n }).map((_, idx) => (
        <div key={idx} className="cf-scanner-row cf-skeleton-row" aria-hidden="true">
          <div className="cf-row-main">
            <span className="cf-skel cf-skel-avatar" />
            <span className="cf-skel cf-skel-text" style={{ width: 180, height: 14 }} />
          </div>
          <div className="cf-scheduler-meta">
            <div className="cf-scheduler-schedule">
              <span className="cf-skel cf-skel-text" style={{ width: 58, height: 14 }} />
              <span className="cf-skel cf-skel-text" style={{ width: 48, height: 12 }} />
            </div>
            <span className="cf-skel cf-skel-switch" />
          </div>
          <div className="cf-row-actions">
            <span className="cf-skel cf-skel-btn" />
            <span className="cf-skel cf-skel-btn" />
            <span className="cf-skel cf-skel-btn" />
          </div>
        </div>
      ))}
    </>
  );
}

export function SchedulerPage() {
  const {
    schedulers,
    schedulerPagination,
    schedulerCounts,
    schedulerLoading,
    schedulerLoaded,
    schedulerRevealing,
    schedulerErrorStatus,
    pending,
    loadSchedulerList,
    toggleSchedulerStatus,
    runSchedulerNow,
    removeScheduler,
  } = useAppData();
  const { user, loading: authLoading } = useAuth();
  const { locale, messages, t } = useI18n();
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SchedulerItem | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (user) {
      void loadSchedulerList({ page, limit: LIST_PAGE_SIZE, showLoading: true });
    }
  }, [loadSchedulerList, page, user]);

  if (!user) return null;

  const statusHeading = !schedulerLoading ? getHttpStatusHeading(schedulerErrorStatus) : null;
  if (statusHeading) {
    return (
      <div className="cf-status-view cf-view" id="schedulerStatusView">
        <h1 className="cf-hero-heading">{statusHeading}</h1>
      </div>
    );
  }

  const revealCls = schedulerRevealing ? ' is-revealing' : '';

  return (
    <div className="cf-list-stack cf-view" id="schedulerView">
      <section className="cf-scanner-panel" id="scheduler-section">
        <div className="cf-scanner-header">
          <div className="cf-scanner-title-wrap">
            <h2 className="cf-scanner-heading">{t('scheduler.title')}</h2>
            <CountBadge
              id="schedulerCountBadge"
              value={t('common.countWithItems', { count: schedulerCounts.all })}
              ready={schedulerLoaded}
            />
          </div>
          <div className="cf-scanner-controls">
            <button
              type="button"
              className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-primary-ghost"
              id="openSchedulerModalBtn"
              onClick={() => {
                setEditingItem(null);
                setDrawerOpen(true);
              }}
            >
              <PlusIcon />
              <span>{t('scheduler.add')}</span>
            </button>
          </div>
        </div>

        <div className="cf-scanner-list" id="schedulerListContainer">
          {schedulerLoading ? (
            <SchedulerSkeletonList count={schedulers.length || 1} />
          ) : schedulers.length === 0 ? (
            <div className={`cf-empty-box${revealCls}`}>{t('scheduler.empty')}</div>
          ) : (
            schedulers.map((item) => {
              const uuid = item.scheduler_uuid || '';
              const url = item.github_url || '';
              const dayIdx = Number(item.scheduler_day);
              const dayName =
                messages.scheduler.days[dayIdx] ?? t('scheduler.dayFallback', { day: item.scheduler_day });
              const timeStr = formatScheduleTime(item.scheduler_time, locale);
              const isActive = Number(item.scheduler_status) === 1;
              const toggleLoading = pending.has(`sched-toggle:${uuid}`);
              const runLoading = pending.has(`sched-run:${uuid}`);
              const delLoading = pending.has(`sched-del:${uuid}`);

              return (
                <div key={uuid} className={`cf-scanner-row${revealCls}`} data-scheduler-uuid={uuid}>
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

                  <div className="cf-scheduler-meta">
                    <div className="cf-scheduler-schedule">
                      <span className="cf-scheduler-day">{t('scheduler.everyWeek', { day: dayName })}</span>
                      <span className="cf-scheduler-time">
                        <ScheduleClockIcon hour={item.scheduler_time} />
                        <span>{timeStr}</span>
                      </span>
                    </div>
                    <label
                      className="cf-switch-label"
                      title={isActive ? t('scheduler.active') : t('scheduler.inactive')}
                    >
                      <input
                        type="checkbox"
                        className="cf-switch-input"
                        checked={isActive}
                        disabled={toggleLoading}
                        onChange={(e) => void toggleSchedulerStatus(uuid, e.target.checked)}
                      />
                      <span className="cf-switch-track" aria-hidden="true">
                        <span className="cf-switch-thumb" />
                      </span>
                    </label>
                  </div>

                  <div className="cf-row-actions">
                    <button
                      type="button"
                      className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon${runLoading ? ' is-loading' : ''}`}
                      disabled={runLoading}
                      aria-busy={runLoading || undefined}
                      title={t('scheduler.runNow')}
                      aria-label={t('scheduler.runNow')}
                      onClick={() => void runSchedulerNow(uuid)}
                    >
                      <PlayIcon />
                    </button>
                    <button
                      type="button"
                      className="cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon"
                      title={t('common.edit')}
                      aria-label={t('common.edit')}
                      onClick={() => {
                        setEditingItem(item);
                        setDrawerOpen(true);
                      }}
                    >
                      <EditIcon />
                    </button>
                    <button
                      type="button"
                      className={`cf-kumo-btn cf-kumo-btn-sm cf-kumo-btn-icon cf-btn-delete${delLoading ? ' is-loading' : ''}`}
                      disabled={delLoading}
                      aria-busy={delLoading || undefined}
                      title={t('common.delete')}
                      aria-label={t('common.delete')}
                      onClick={() => void removeScheduler(uuid)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <PaginationBar
          pagination={schedulerPagination}
          disabled={schedulerLoading}
          onPageChange={setPage}
        />
      </section>

      <SchedulerDrawer
        open={Boolean(user) && drawerOpen}
        editingItem={editingItem}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
