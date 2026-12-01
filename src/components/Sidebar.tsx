import { NavLink, useLocation } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { BrandSymbol, BrandWordmark } from './BrandLogo';
import { CountBadge } from './CountBadge';
import {
  ClockNavIcon,
  CollapseSidebarIcon,
  ReportDocIcon,
  SearchIcon,
  SettingsIcon,
  SpinnerIcon,
  WarningIcon,
} from './Icons';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const { counts, sandboxLoaded } = useAppData();
  const { user } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const isReportsActive = location.pathname === '/reports' || location.pathname.startsWith('/reports/');
  const isSettingsActive = location.pathname === '/settings' || location.pathname.startsWith('/settings/');
  const toggleMenuLabel = t(collapsed ? 'nav.expandMenu' : 'nav.collapseMenu');

  return (
    <aside className="cf-sidebar" id="sidebar" data-nosnippet>
      <div className="cf-sidebar-user-header" title={user ? user.email : 'AutoSCA'}>
        <BrandSymbol className="cf-sidebar-brand-icon" />
        {user ? (
          <span className="cf-sidebar-user-email">{user.email}</span>
        ) : (
          <BrandWordmark className="cf-sidebar-brand-wordmark" />
        )}
      </div>

      <div className="cf-sidebar-body">
        <ul className="cf-nav-list">
          <li>
            <NavLink
              to="/"
              end
              title={collapsed ? t('nav.home') : undefined}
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
                title={collapsed ? t('nav.scheduler') : undefined}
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
              title={collapsed ? t('nav.running') : undefined}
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
              title={collapsed ? t('nav.reports') : undefined}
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
              title={collapsed ? t('nav.failed') : undefined}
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
                  title={collapsed ? t('nav.settings') : undefined}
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
          title={toggleMenuLabel}
          aria-label={toggleMenuLabel}
          onClick={onToggleCollapse}
        >
          <CollapseSidebarIcon />
        </button>
      </div>
    </aside>
  );
}
