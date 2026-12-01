import { createContext, Fragment, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  CONSOLE_LOCALES,
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  PLURAL_SEPARATOR,
} from './i18n.constants';
import type { ConsoleLocale, I18nContextValue, MessageParams, Translate } from './i18n.types';
import en from './locales/en.json';
import fr from './locales/fr.json';

// The console's words, in English and French. Messages keep the Nuxt console's syntax: `{name}`
// interpolates, "one | many" (or "zero | one | many") picks a form by count. Each section adds
// its own words beside its pages (pages/<section>/<section>.messages.<locale>.json), merged over
// the shared files.
const SECTION_MESSAGES = import.meta.glob<Record<string, unknown>>(
  '../pages/*/*.messages.*.json',
  { eager: true, import: 'default' },
);

function merge(base: unknown, extra: unknown): unknown {
  if (!isObject(base) || !isObject(extra)) return extra;
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) merged[key] = merge(base[key], value);
  return merged;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function withSections(locale: ConsoleLocale, base: unknown): unknown {
  return Object.entries(SECTION_MESSAGES)
    .filter(([path]) => path.endsWith(`.messages.${locale}.json`))
    .reduce((messages, [, extra]) => merge(messages, extra), base);
}

const MESSAGES: Readonly<Record<ConsoleLocale, unknown>> = {
  en: withSections('en', en),
  fr: withSections('fr', fr),
};

function lookup(messages: unknown, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') {
      return undefined;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function pluralForm(message: string, count: number): string {
  const forms = message.split(PLURAL_SEPARATOR);
  if (forms.length === 1) {
    return message;
  }
  if (forms.length === 2) {
    return (count === 1 ? forms[0] : forms[1]) ?? message;
  }
  const index = count === 0 ? 0 : count === 1 ? 1 : 2;
  return forms[index] ?? message;
}

function interpolate(message: string, params: MessageParams): string {
  return message.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

function initialLocale(): ConsoleLocale {
  try {
    const kept = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (kept && (CONSOLE_LOCALES as readonly string[]).includes(kept)) {
      return kept as ConsoleLocale;
    }
  } catch {
    // Storage refused: follow the browser.
  }
  const browser = navigator.language.slice(0, 2);
  return (CONSOLE_LOCALES as readonly string[]).includes(browser)
    ? (browser as ConsoleLocale)
    : DEFAULT_LOCALE;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<ConsoleLocale>(initialLocale);

  const setLocale = useCallback((next: ConsoleLocale) => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Storage refused: the choice lasts this visit.
    }
    document.documentElement.lang = next;
    setLocaleState(next);
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const messages = MESSAGES[locale];
    const t = ((key: string, countOrParams?: number | MessageParams, maybe?: MessageParams) => {
      const message = lookup(messages, key) ?? lookup(MESSAGES[DEFAULT_LOCALE], key) ?? key;
      if (typeof countOrParams === 'number') {
        return interpolate(pluralForm(message, countOrParams), {
          count: countOrParams,
          n: countOrParams,
          ...maybe,
        });
      }
      return interpolate(message, countOrParams ?? {});
    }) as Translate;
    const te = (key: string) => lookup(messages, key) !== undefined;
    return { locale, setLocale, t, te };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useI18n is used outside the I18nProvider');
  }
  return value;
}

// A message with rich parts: each `{name}` is replaced by the node of the same name (a link, a
// bold word), the rest stays text. Never HTML in the messages.
export function Trans({
  k,
  values,
  count,
}: {
  k: string;
  values: Readonly<Record<string, ReactNode>>;
  count?: number;
}) {
  const { t } = useI18n();
  const message = count === undefined ? t(k) : t(k, count);
  const parts = message.split(/(\{\w+\})/g);
  return (
    <>
      {parts.map((part, index) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1];
        return <Fragment key={index}>{name && name in values ? values[name] : part}</Fragment>;
      })}
    </>
  );
}
