import { PRIVACY_POLICY_URL } from '../constants/api';
import { useI18n } from '../context/I18nContext';

interface SiteFooterProps {
  className?: string;
}

export function SiteFooter({ className }: SiteFooterProps) {
  const { t } = useI18n();

  return (
    <footer
      className={`cf-home-footer${className ? ` ${className}` : ''}`}
      aria-label={t('privacy.footerAria')}
    >
      <span>
        © 2026 <strong className="cf-home-footer-brand">AutoSCA.</strong> All rights reserved.
      </span>
      <span className="cf-home-footer-sep" aria-hidden="true">|</span>
      <a
        href={PRIVACY_POLICY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="cf-home-footer-link"
      >
        {t('privacy.title')}
      </a>
    </footer>
  );
}
