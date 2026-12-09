import type { ConsoleLocale } from './i18n.types';
import enCloud from './locales/en.cloud.json';
import en from './locales/en.json';
import frCloud from './locales/fr.cloud.json';
import fr from './locales/fr.json';

// The console's shared words, in English and French.
export const SHARED_MESSAGES: Readonly<Record<ConsoleLocale, unknown>> = { en, fr };

// Each section adds its own words beside its pages
// (pages/<section>/<section>.messages.<locale>.json), merged over the shared files.
export const SECTION_MESSAGES = import.meta.glob<Record<string, unknown>>(
  '../pages/*/*.messages.*.json',
  { eager: true, import: 'default' },
);

// In cloud mode a developer manages an application, never the instance (ADR-022 § 8): the
// messages that name the instance are worded again for an application, over the same keys. A
// message about a page cloud mode does not have keeps its words: nobody reads it there.
export const CLOUD_MESSAGES: Readonly<Record<ConsoleLocale, unknown>> = {
  en: enCloud,
  fr: frCloud,
};
