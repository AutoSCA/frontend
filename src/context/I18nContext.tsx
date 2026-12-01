import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_LOCALE,
  getLocaleBundle,
  getMessages,
  isSupportedLocale,
  setActiveLocale,
  t as translateKey,
  type Locale,
  type LocaleMessages,
  type MessageKey,
  type MessageParams,
} from '../locales';

const STORAGE_KEY_LOCALE = 'locale';

function getInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_LOCALE);
    if (isSupportedLocale(saved)) return saved;
  } catch {
    // ignore storage restriction
  }
  return DEFAULT_LOCALE;
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  messages: LocaleMessages;
  t: (key: MessageKey, params?: MessageParams) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const initial = getInitialLocale();
    setActiveLocale(initial);
    return initial;
  });

  useEffect(() => {
    setActiveLocale(locale);
    const bundle = getLocaleBundle(locale);
    document.documentElement.lang = bundle.htmlLang;
    document.title = bundle.messages.meta.title;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) {
      descMeta.setAttribute('content', bundle.messages.meta.description);
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    if (!isSupportedLocale(next)) return;
    setActiveLocale(next);
    try {
      localStorage.setItem(STORAGE_KEY_LOCALE, next);
    } catch {
      // ignore storage restriction
    }
    setLocaleState(next);
  }, []);

  const messages = useMemo(() => getMessages(locale), [locale]);

  const t = useCallback(
    (key: MessageKey, params?: MessageParams) => translateKey(key, params, locale),
    [locale]
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, messages, t }),
    [locale, setLocale, messages, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
