import type { ConsoleMode } from '@/mode/mode.types';
import type { ConsoleLocale } from './i18n.types';
import { CLOUD_MESSAGES, SECTION_MESSAGES, SHARED_MESSAGES } from './messages.constants';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function merge(base: unknown, extra: unknown): unknown {
  if (!isObject(base) || !isObject(extra)) return extra;
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) merged[key] = merge(base[key], value);
  return merged;
}

// Every message of a locale, as the console words them in a mode: the shared words, each
// section's over them, and in cloud mode the words of an application over those.
export function messagesOf(mode: ConsoleMode['kind'], locale: ConsoleLocale): unknown {
  const messages = Object.entries(SECTION_MESSAGES)
    .filter(([path]) => path.endsWith(`.messages.${locale}.json`))
    .reduce((merged, [, extra]) => merge(merged, extra), SHARED_MESSAGES[locale]);
  return mode === 'cloud' ? merge(messages, CLOUD_MESSAGES[locale]) : messages;
}
