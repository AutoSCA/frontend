import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SearchIcon, SpinnerIcon } from '../components/Icons';
import { SiteFooter } from '../components/SiteFooter';
import { useAppData } from '../context/AppDataContext';
import { useI18n } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { isValidGithubInput } from '../utils/format';

export function HomePage() {
  const { createScannerFromUrl } = useAppData();
  const { showToast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const [value, setValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const state = location.state as { focusSearch?: number } | null;
    if (state?.focusSearch) {
      inputRef.current?.focus();
    }
  }, [location.state]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = value.trim();
    if (!trimmed) return;

    if (!isValidGithubInput(trimmed)) {
      showToast(t('home.invalidGithubUrl'));
      return;
    }

    setSubmitting(true);
    try {
      const ok = await createScannerFromUrl(trimmed);
      if (ok) {
        setValue('');
        navigate('/running');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cf-home-page cf-view" id="homeView">
      <div className="cf-home-stack">
        <div className="cf-hero-heading-wrap">
          <h1 className="cf-hero-heading">{t('home.heroTitle')}</h1>
        </div>

        <form
          className={`cf-search-outer${submitting ? ' is-loading' : ''}`}
          id="topSearchForm"
          onSubmit={handleSubmit}
        >
          <div className="cf-search-inner-frame">
            <label className="cf-search-input-group" htmlFor="mainSearchOrUrlInput">
              <div className="cf-search-addon-start">
                <SearchIcon className="cf-search-glass" />
                <SpinnerIcon className="cf-spinner-icon cf-search-spinner" />
              </div>
              <input
                ref={inputRef}
                id="mainSearchOrUrlInput"
                type="text"
                className="cf-search-main-input"
                placeholder={t('home.searchPlaceholder')}
                autoComplete="off"
                value={value}
                disabled={submitting}
                onChange={(e) => setValue(e.target.value)}
              />
              <div className="cf-search-addon-end">
                <kbd className="cf-kbd-box">Ctrl</kbd>
                <kbd className="cf-kbd-box">K</kbd>
              </div>
            </label>
          </div>
        </form>
      </div>

      <SiteFooter />
    </div>
  );
}
