import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { en, type MessageKey, type Messages } from './en';
import { he } from './he';
import { DEFAULT_LOCALE, getDirection, type Locale } from './locales';

export * from './locales';
export type { MessageKey };

const DICTIONARIES: Record<Locale, Messages> = { en, he };

export type TranslateFn = (key: MessageKey, values?: Record<string, string | number>) => string;

export function translate(locale: Locale, key: MessageKey, values?: Record<string, string | number>) {
  const template = DICTIONARIES[locale][key] ?? en[key];

  if (!values) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

interface I18nContextValue {
  locale: Locale;
  dir: 'ltr' | 'rtl';

  /** true when the language was chosen explicitly with ?lang= and should be kept in links */
  explicit: boolean;
}

const I18nContext = createContext<I18nContextValue>({ locale: DEFAULT_LOCALE, dir: 'ltr', explicit: false });

export function I18nProvider({
  locale,
  explicit = false,
  children,
}: {
  locale: Locale;
  explicit?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ locale, dir: getDirection(locale), explicit }), [locale, explicit]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Current language plus `t()` for looking up texts. */
export function useI18n() {
  const context = useContext(I18nContext);

  const t = useCallback<TranslateFn>((key, values) => translate(context.locale, key, values), [context.locale]);

  /** Keeps ?lang= on internal links when the partner chose the language. */
  const localizeHref = useCallback(
    (href: string) => {
      if (!context.explicit) {
        return href;
      }

      const url = new URL(href, 'http://local');
      url.searchParams.set('lang', context.locale);

      return `${url.pathname}${url.search}${url.hash}`;
    },
    [context.explicit, context.locale],
  );

  return { ...context, t, localizeHref };
}
