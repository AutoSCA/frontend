import { getCweResources, type Locale } from '../locales';

export { CWE_KO_NAMES, CWE_SPECIAL_KO_NAMES } from '../locales/ko/cwe';

export interface FormattedCwe {
  text: string;
  href: string;
  title: string;
}

export function formatCweDisplay(cwe: string, locale?: Locale): FormattedCwe {
  const { names, specialNames } = getCweResources(locale);
  const raw = String(cwe || '').trim();
  const specialKey = Object.keys(specialNames).find((k) => k.toLowerCase() === raw.toLowerCase());
  if (specialKey) {
    const localized = specialNames[specialKey];
    return { text: localized, href: '', title: `${raw} · ${localized}` };
  }
  const numMatch = raw.match(/(\d+)/);
  if (!numMatch) return { text: raw, href: '', title: raw };
  const num = Number(numMatch[1]);
  const localized = names[num];
  return {
    text: localized || raw,
    href: `https://cwe.mitre.org/data/definitions/${num}.html`,
    title: localized ? `${raw} · ${localized}` : raw,
  };
}
