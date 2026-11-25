import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog } from './ConfirmDialog';
import { MoonIcon, SignInIcon, SignOutIcon, SunIcon } from './Icons';

export function Topbar() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const loggingOutRef = useRef(false);
  const label = theme === 'dark' ? t('theme.switchToLight') : t('theme.switchToDark');

  const handleConfirmLogout = async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setLoggingOut(true);
    try {
      await logout();
      setLogoutModalOpen(false);
      showToast(t('auth.toast.logoutSuccess'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('auth.toast.authFailed'));
    } finally {
      loggingOutRef.current = false;
      setLoggingOut(false);
    }
  };

  return (
    <>
      <header className="cf-topbar">
        <div className="cf-topbar-left" />
        <div className="cf-topbar-right">
          <button
            type="button"
            className="cf-theme-toggle"
            id="themeToggleBtn"
            title={label}
            aria-label={label}
            onClick={toggleTheme}
          >
            <span className="cf-theme-icon-wrap" aria-hidden="true">
              <MoonIcon />
              <SunIcon />
            </span>
          </button>

          <span className="cf-topbar-divider" aria-hidden="true" />
          {user ? (
            <button
              type="button"
              className="cf-theme-toggle cf-topbar-logout-btn"
              id="topbarLogoutBtn"
              title={t('auth.logoutAction')}
              aria-label={t('auth.logoutAction')}
              disabled={loggingOut}
              onClick={() => setLogoutModalOpen(true)}
            >
              <SignOutIcon className="" />
            </button>
          ) : (
            <button
              type="button"
              className="cf-topbar-login-btn"
              id="topbarLoginBtn"
              onClick={() => navigate('/login')}
            >
              <SignInIcon className="" />
              <span>{t('auth.loginAction')}</span>
            </button>
          )}
        </div>
      </header>

      <ConfirmDialog
        open={logoutModalOpen}
        title={t('auth.logoutConfirmTitle')}
        description={t('auth.logoutConfirmDesc')}
        confirmLabel={t('auth.logoutAction')}
        cancelLabel={t('common.cancel')}
        destructive
        busy={loggingOut}
        onConfirm={() => void handleConfirmLogout()}
        onCancel={() => {
          if (!loggingOutRef.current) setLogoutModalOpen(false);
        }}
      />
    </>
  );
}
