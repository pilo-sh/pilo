import type { ConsoleLocale } from './i18n.types';

export const CONSOLE_LOCALES: readonly ConsoleLocale[] = ['en', 'fr'];
export const DEFAULT_LOCALE: ConsoleLocale = 'en';

// The admin's language, kept in this browser (the same key as the Nuxt console's cookie).
export const LOCALE_STORAGE_KEY = 'console_locale';

// A plural message lists its forms separated by this: "one | many" or "zero | one | many".
export const PLURAL_SEPARATOR = ' | ';
