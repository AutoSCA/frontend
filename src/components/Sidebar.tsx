import { NavLink, useLocation } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { CountBadge } from './CountBadge';
import {
  ClockNavIcon,
  CollapseSidebarIcon,
  ReportDocIcon,
  SearchIcon,
  SettingsIcon,
  SpinnerIcon,
  UserIcon,
  WarningIcon,
} from './Icons';

interface SidebarProps {
  onToggleCollapse: () => void;
}

export function Sidebar({ onToggleCollapse }: SidebarProps) {
  const { counts, sandboxLoaded } = useAppData();
  const { user } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const isReportsActive = location.pathname === '/reports' || location.pathname.startsWith('/reports/');
  const isSettingsActive = location.pathname === '/settings' || location.pathname.startsWith('/settings/');

  return (
    <aside className="cf-sidebar" id="sidebar">
      {user && (
        <div className="cf-sidebar-user-header" title={user.email}>
          <UserIcon className="cf-nav-icon" />
          <span className="cf-sidebar-user-email">{user.email}</span>
        </div>
      )}

      <div className="cf-sidebar-body">
        <ul className="cf-nav-list">
          <li>
            <NavLink
              to="/"
              end
              title={t('nav.home')}
              className={({ isActive }) => `cf-nav-item${isActive ? ' active' : ''}`}
            >
              <SearchIcon className="cf-nav-icon" />
              <span className="cf-nav-text">{t('nav.home')}</span>
            </NavLink>
          </li>
          {user && (
            <li>
              <NavLink
                to="/scheduler"
                title={t('nav.scheduler')}
                className={({ isActive }) => `cf-nav-item${isActive ? ' active' : ''}`}
              >
                <ClockNavIcon className="cf-nav-icon" />
                <span className="cf-nav-text">{t('nav.scheduler')}</span>
              </NavLink>
            </li>
          )}
        </ul>

        <div className="cf-nav-separator" />

        <ul className="cf-nav-list">
          <li>
            <NavLink
              to="/running"
              title={t('nav.running')}
              className={({ isActive }) =>
                `cf-nav-item${isActive ? ' active' : ''}${counts.running > 0 ? ' is-running' : ''}`
              }
            >
              <SpinnerIcon className="cf-nav-icon cf-spinner-icon" />
              <span className="cf-nav-text">{t('nav.running')}</span>
              <CountBadge id="sideCountRunning" value={counts.running} ready={sandboxLoaded} delayMs={0} />
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/reports"
              title={t('nav.reports')}
              className={() => `cf-nav-item${isReportsActive ? ' active' : ''}`}
            >
              <ReportDocIcon className="cf-nav-icon" />
              <span className="cf-nav-text">{t('nav.reports')}</span>
              <CountBadge id="sideCountCompleted" value={counts.completed} ready={sandboxLoaded} delayMs={55} />
            </NavLink>
          </li>
          <li>
            <NavLink
              to="/failed"
              title={t('nav.failed')}
              className={({ isActive }) => `cf-nav-item${isActive ? ' active' : ''}`}
            >
              <WarningIcon className="cf-nav-icon" />
              <span className="cf-nav-text">{t('nav.failed')}</span>
              <CountBadge id="sideCountFailed" value={counts.failed} ready={sandboxLoaded} delayMs={110} />
            </NavLink>
          </li>
        </ul>

        {user && (
          <>
            <div className="cf-nav-separator" />

            <ul className="cf-nav-list">
              <li>
                <NavLink
                  to="/settings"
                  title={t('nav.settings')}
                  className={() => `cf-nav-item${isSettingsActive ? ' active' : ''}`}
                >
                  <SettingsIcon className="cf-nav-icon" />
                  <span className="cf-nav-text">{t('nav.settings')}</span>
                </NavLink>
              </li>
            </ul>
          </>
        )}
      </div>

      <div className="cf-sidebar-footer">
        <button
          type="button"
          className="cf-collapse-btn"
          id="sidebarCollapseBtn"
          aria-label={t('nav.toggleSidebar')}
          onClick={onToggleCollapse}
        >
          <CollapseSidebarIcon />
        </button>
      </div>
    </aside>
  );
}
