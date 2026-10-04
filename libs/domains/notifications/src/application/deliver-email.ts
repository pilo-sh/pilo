import type { SecretCipher } from '@pilo-platform/encryption';
import { assertEmailType } from '../domain/email-type.js';
import { EmailNotConfiguredError } from '../domain/errors.js';
import { sendWithSettings } from './email-sender.js';
import { resolveTemplate } from './email-templates.js';
import type {
  EmailSettingsRepository,
  EmailTemplateRepository,
  EmailTransport,
  OutgoingEmail,
} from './notifications.types.js';

// Worker side: renders with the current templates and settings, then sends. Throwing makes the
// job retry (missing settings included: the admin may configure them meanwhile).
export class DeliverEmail {
  constructor(
    private readonly settings: EmailSettingsRepository,
    private readonly templates: EmailTemplateRepository,
    private readonly transport: EmailTransport,
    private readonly cipher: SecretCipher,
  ) {}

  async execute(email: OutgoingEmail): Promise<void> {
    const type = assertEmailType(email.type);
    const settings = await this.settings.get();
    if (!settings) {
      throw new EmailNotConfiguredError();
    }
    const locales = email.locale
      ? [email.locale, settings.defaultLocale]
      : [settings.defaultLocale];
    const template = await resolveTemplate(this.templates, type, locales);
    await sendWithSettings(
      this.transport,
      this.cipher,
      settings,
      email.to,
      template,
      email.variables,
    );
  }
}
