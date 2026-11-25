import { koCwe } from './ko/cwe';
import { koMessages } from './ko/messages';
import type { CweLocaleResources, Locale, LocaleBundle, LocaleMessages, MessageKey, MessageParams } from './types';

export type { CweLocaleResources, Locale, LocaleBundle, LocaleMessages, MessageKey, MessageParams } from './types';

export const DEFAULT_LOCALE: Locale = 'ko';

export const LOCALES: Record<Locale, LocaleBundle> = {
  ko: {
    htmlLang: 'ko-KR',
    messages: koMessages,
    cwe: koCwe,
  },
};

export const SUPPORTED_LOCALES = Object.keys(LOCALES) as Locale[];

export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && value in LOCALES;
}

let activeLocale: Locale = DEFAULT_LOCALE;

export function getActiveLocale(): Locale {
  return activeLocale;
}

export function setActiveLocale(locale: Locale): void {
  activeLocale = locale;
}

export function getLocaleBundle(locale: Locale = activeLocale): LocaleBundle {
  return LOCALES[locale] ?? LOCALES[DEFAULT_LOCALE];
}

export function getMessages(locale: Locale = activeLocale): LocaleMessages {
  return getLocaleBundle(locale).messages;
}

export function getCweResources(locale: Locale = activeLocale): CweLocaleResources {
  return getLocaleBundle(locale).cwe;
}

export function formatMessage(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match
  );
}

function resolveKey(messages: LocaleMessages, key: MessageKey): string {
  const parts = key.split('.');
  let current: unknown = messages;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return key;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : key;
}

export function t(key: MessageKey, params?: MessageParams, locale: Locale = activeLocale): string {
  const raw = resolveKey(getMessages(locale), key);
  return formatMessage(raw, params);
}
