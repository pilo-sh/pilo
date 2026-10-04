import { DEFAULT_EMAIL_TEMPLATES } from '../domain/default-email-templates.constants.js';
import { FALLBACK_TEMPLATE_LOCALE } from '../domain/notifications.constants.js';
import type { EmailTemplateContent, EmailType } from '../domain/notifications.types.js';
import type { EmailTemplateRepository } from './notifications.types.js';

export function builtInTemplate(type: EmailType, locale: string): EmailTemplateContent | null {
  return DEFAULT_EMAIL_TEMPLATES[type][locale] ?? null;
}

// Override in the requested locale, then built-in in that locale, then the same in the
// instance default locale, then the built-in fallback locale.
export async function resolveTemplate(
  templates: EmailTemplateRepository,
  type: EmailType,
  locales: string[],
): Promise<EmailTemplateContent> {
  for (const locale of [...locales, FALLBACK_TEMPLATE_LOCALE]) {
    // oxlint-disable-next-line no-await-in-loop -- ordered fallback, stops at the first match
    const override = await templates.find(type, locale);
    const content = override?.content ?? builtInTemplate(type, locale);
    if (content) {
      return content;
    }
  }
  throw new Error(`No template available for ${type}`);
}
