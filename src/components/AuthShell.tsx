import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon, MoonIcon, SunIcon } from './Icons';
import { SiteFooter } from './SiteFooter';
import { useI18n } from '../context/I18nContext';
import { useTheme } from '../context/ThemeContext';
import { clearPostLoginRedirect } from '../utils/authRedirect';

interface AuthShellProps {
  id: string;
  title: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthShell({ id, title, children, footer }: AuthShellProps) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useI18n();
  const navigate = useNavigate();
  const themeLabel = theme === 'dark' ? t('theme.switchToLight') : t('theme.switchToDark');

  return (
    <div className="cf-auth-shell" id={id}>
      <header className="cf-auth-topbar">
        <button
          type="button"
          className="cf-auth-back-btn"
          title={t('auth.backToHome')}
          aria-label={t('auth.backToHome')}
          onClick={() => {
            clearPostLoginRedirect();
            navigate('/');
          }}
        >
          <ArrowLeftIcon />
        </button>

        <button
          type="button"
          className="cf-theme-toggle"
          id="authThemeToggleBtn"
          title={themeLabel}
          aria-label={themeLabel}
          onClick={toggleTheme}
        >
          <span className="cf-theme-icon-wrap" aria-hidden="true">
            <MoonIcon />
            <SunIcon />
          </span>
        </button>
      </header>

      <main className="cf-auth-main">
        <section className="cf-auth-container" aria-labelledby="authCardTitle">
          <h1 className="cf-auth-title" id="authCardTitle">
            {title}
          </h1>

          {children}

          <div className="cf-auth-links">{footer}</div>

          <SiteFooter className="cf-auth-site-footer" />
        </section>
      </main>
    </div>
  );
}
