/**
 * Languages CreaditorX is translated into. To add one: add its code here, create a
 * dictionary file next to en.ts, and register it in dictionaries.ts.
 */
export const LOCALES = {
  en: { label: 'English', dir: 'ltr' },
  he: { label: 'עברית', dir: 'rtl' },
} as const;

export type Locale = keyof typeof LOCALES;

export const DEFAULT_LOCALE: Locale = 'en';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && value in LOCALES;
}

export function getDirection(locale: Locale) {
  return LOCALES[locale].dir;
}

/** Turns "he", "he-IL", "iw", "Heb" (SendMsg) into a supported locale, if possible. */
export function normalizeLocale(value: string | null | undefined): Locale | undefined {
  if (!value) {
    return undefined;
  }

  const code = value.trim().toLowerCase().split(/[-_]/)[0];

  if (code === 'iw' || code === 'heb') {
    return 'he';
  }

  if (code === 'eng') {
    return 'en';
  }

  return isLocale(code) ? code : undefined;
}

/**
 * Picks the language for a request: an explicit ?lang= (set by the partner product
 * when it embeds CreaditorX) wins, then the browser's preferred languages.
 */
export function detectLocale(url: URL, acceptLanguage: string | null): Locale {
  const fromQuery = normalizeLocale(url.searchParams.get('lang'));

  if (fromQuery) {
    return fromQuery;
  }

  for (const part of (acceptLanguage ?? '').split(',')) {
    const locale = normalizeLocale(part.split(';')[0]);

    if (locale) {
      return locale;
    }
  }

  return DEFAULT_LOCALE;
}
