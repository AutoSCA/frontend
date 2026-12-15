import { NavLink, useLocation } from 'react-router-dom';
import { appConfig } from '../config';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { BrandSymbol, BrandWordmark } from './BrandLogo';
import { CountBadge } from './CountBadge';
import {
  ClockNavIcon,
  CollapseSidebarIcon,
  CommunityIcon,
  ExternalIcon,
  ReportDocIcon,
  SearchIcon,
  SettingsIcon,
  SparkleIcon,
  SpinnerIcon,
  WarningIcon,
} from './Icons';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const {
    counts,
    agentCounts,
    scannerLoaded,
    agentLoaded,
  } = useAppData();
  const { user } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const isReportsActive = location.pathname === '/reports' || location.pathname.startsWith('/reports/');
  const isAiVerifyingActive =
    location.pathname === '/ai-verifying' || location.pathname.startsWith('/ai-verifying/');
  const isAiReportsActive =
    location.pathname === '/ai-reports' || location.pathname.startsWith('/ai-reports/');
  const isAiFailedActive =
    location.pathname === '/ai-failed' || location.pathname.startsWith('/ai-failed/');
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
        {user && <div className="cf-nav-section-title">{t('nav.sectionSca')}</div>}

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
              <CountBadge id="sideCountRunning" value={counts.running} ready={scannerLoaded} delayMs={0} />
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
              <CountBadge id="sideCountCompleted" value={counts.completed} ready={scannerLoaded} delayMs={55} />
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
              <CountBadge id="sideCountFailed" value={counts.failed} ready={scannerLoaded} delayMs={110} />
            </NavLink>
          </li>
        </ul>

        {user && (
          <>
            <div className="cf-nav-separator" />
            <div className="cf-nav-section-title">{t('nav.sectionAi')}</div>

            <ul className="cf-nav-list">
              <li>
                <NavLink
                  to="/ai-verifying"
                  title={collapsed ? t('nav.aiVerifyingTooltip') : undefined}
                  className={() =>
                    `cf-nav-item${isAiVerifyingActive ? ' active' : ''}${
                      agentCounts.running > 0 ? ' is-running' : ''
                    }`
                  }
                >
                  <SparkleIcon className="cf-nav-icon cf-ai-nav-icon" />
                  <span className="cf-nav-text">{t('nav.aiVerifying')}</span>
                  <CountBadge id="sideCountAiVerifying" value={agentCounts.running} ready={agentLoaded} delayMs={0} />
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/ai-reports"
                  title={collapsed ? t('nav.aiReportsTooltip') : undefined}
                  className={() => `cf-nav-item${isAiReportsActive ? ' active' : ''}`}
                >
                  <ReportDocIcon className="cf-nav-icon" />
                  <span className="cf-nav-text">{t('nav.aiReports')}</span>
                  <CountBadge id="sideCountAiReports" value={agentCounts.completed} ready={agentLoaded} delayMs={55} />
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/ai-failed"
                  title={collapsed ? t('nav.aiFailedTooltip') : undefined}
                  className={() => `cf-nav-item${isAiFailedActive ? ' active' : ''}`}
                >
                  <WarningIcon className="cf-nav-icon" />
                  <span className="cf-nav-text">{t('nav.aiFailed')}</span>
                  <CountBadge id="sideCountAiFailed" value={agentCounts.failed} ready={agentLoaded} delayMs={110} />
                </NavLink>
              </li>
            </ul>
          </>
        )}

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

        <div className="cf-nav-separator" />

        <ul className="cf-nav-list">
          <li>
            <a
              href={appConfig.site.communityUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={collapsed ? t('nav.community') : undefined}
              className="cf-nav-item"
            >
              <CommunityIcon className="cf-nav-icon" />
              <span className="cf-nav-text">{t('nav.community')}</span>
              <ExternalIcon className="cf-nav-chevron" />
            </a>
          </li>
        </ul>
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
