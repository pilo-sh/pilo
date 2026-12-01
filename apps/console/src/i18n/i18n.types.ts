import type messages from './locales/en.json';

export type ConsoleLocale = 'en' | 'fr';

// The values a message interpolates: `{name}` takes params.name.
export type MessageParams = Readonly<Record<string, string | number>>;

export type Messages = typeof messages;

// t(key, params?) or t(key, count, params?): a count picks the plural form ("one | many").
export interface Translate {
  (key: string, params?: MessageParams): string;
  (key: string, count: number, params?: MessageParams): string;
}

export interface I18nContextValue {
  locale: ConsoleLocale;
  setLocale: (locale: ConsoleLocale) => void;
  t: Translate;
  // Whether a key exists in the current locale's messages.
  te: (key: string) => boolean;
}
