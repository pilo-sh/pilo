import { DEFAULT_EMAIL_TEMPLATES } from '../domain/default-email-templates.constants.js';
import { EMAIL_TYPES } from '../domain/notifications.constants.js';
import type { EffectiveEmailTemplate, EmailTemplateRepository } from './notifications.types.js';

// Every built-in template and every override, overrides taking precedence.
export class ListEmailTemplates {
  constructor(private readonly templates: EmailTemplateRepository) {}

  async execute(): Promise<EffectiveEmailTemplate[]> {
    const effective = new Map<string, EffectiveEmailTemplate>();
    for (const type of EMAIL_TYPES) {
      for (const [locale, content] of Object.entries(DEFAULT_EMAIL_TEMPLATES[type])) {
        effective.set(`${type}:${locale}`, {
          type,
          locale,
          ...content,
          customized: false,
          updatedAt: null,
        });
      }
    }
    for (const override of await this.templates.list()) {
      const state = override.toState();
      effective.set(`${state.type}:${state.locale}`, { ...state, customized: true });
    }
    return [...effective.values()].toSorted((a, b) =>
      `${a.type}:${a.locale}`.localeCompare(`${b.type}:${b.locale}`),
    );
  }
}
