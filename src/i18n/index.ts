import he from './he.json';

export const defaultLocale = 'he' as const;
export const locales = { he } as const;
export type Locale = keyof typeof locales;
export const dirOf: Record<Locale, 'rtl' | 'ltr'> = { he: 'rtl' };
export const ogLocale: Record<Locale, string> = { he: 'he_IL' };

type Dict = Record<string, unknown>;
const get = (d: Dict, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o as Dict | undefined)?.[k], d);

/** t('nav.home') / t('catalog.count', { n: 5, total: 50 }) */
export function useTranslations(lang: Locale = defaultLocale) {
  return function t(key: string, vars: Record<string, string | number> = {}): string {
    const v = get(locales[lang] as Dict, key) ?? get(locales[defaultLocale] as Dict, key);
    if (typeof v !== 'string') throw new Error(`Missing i18n key: ${key}`);
    return v.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
  };
}
export function tList(key: string, lang: Locale = defaultLocale): string[] {
  const v = get(locales[lang] as Dict, key);
  if (!Array.isArray(v)) throw new Error(`Missing i18n list: ${key}`);
  return v as string[];
}
/** Locale-prefixed path. Hebrew lives at the root; future English will live under /en/. */
export const localePath = (path: string, lang: Locale = defaultLocale) =>
  lang === defaultLocale ? path : `/${lang}${path}`;
