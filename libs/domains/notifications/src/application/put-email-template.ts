import { EmailTemplate } from '../domain/email-template.js';
import { assertEmailType } from '../domain/email-type.js';
import type { EmailTemplateContent } from '../domain/notifications.types.js';
import type { Clock, EmailTemplateRepository } from './notifications.types.js';

export class PutEmailTemplate {
  constructor(
    private readonly templates: EmailTemplateRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    type: string;
    locale: string;
    content: EmailTemplateContent;
  }): Promise<EmailTemplate> {
    const template = EmailTemplate.define({
      type: assertEmailType(input.type),
      locale: input.locale,
      content: input.content,
      now: this.clock(),
    });
    await this.templates.save(template);
    return template;
  }
}
