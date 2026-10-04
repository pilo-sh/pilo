import { assertEmailType } from '../domain/email-type.js';
import { EmailTemplateNotFoundError } from '../domain/errors.js';
import type { EmailTemplateRepository } from './notifications.types.js';

// Removes the override: the built-in template (if any) applies again.
export class ResetEmailTemplate {
  constructor(private readonly templates: EmailTemplateRepository) {}

  async execute(input: { type: string; locale: string }): Promise<void> {
    const type = assertEmailType(input.type);
    if (!(await this.templates.delete(type, input.locale))) {
      throw new EmailTemplateNotFoundError(type, input.locale);
    }
  }
}
