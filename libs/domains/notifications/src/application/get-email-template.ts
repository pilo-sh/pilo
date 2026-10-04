import { assertEmailType } from '../domain/email-type.js';
import { EmailTemplateNotFoundError } from '../domain/errors.js';
import { builtInTemplate } from './email-templates.js';
import type { EffectiveEmailTemplate, EmailTemplateRepository } from './notifications.types.js';

export class GetEmailTemplate {
  constructor(private readonly templates: EmailTemplateRepository) {}

  async execute(input: { type: string; locale: string }): Promise<EffectiveEmailTemplate> {
    const type = assertEmailType(input.type);
    const override = await this.templates.find(type, input.locale);
    if (override) {
      return { ...override.toState(), customized: true };
    }
    const content = builtInTemplate(type, input.locale);
    if (!content) {
      throw new EmailTemplateNotFoundError(type, input.locale);
    }
    return { type, locale: input.locale, ...content, customized: false, updatedAt: null };
  }
}
