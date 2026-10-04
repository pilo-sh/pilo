import type { SecretCipher } from '@pilo-platform/encryption';
import { EmailNotConfiguredError, EmailSettingsInvalidError } from '../domain/errors.js';
import { EMAIL_PATTERN } from '../domain/notifications.constants.js';
import { sendWithSettings } from './email-sender.js';
import type { EmailSettingsRepository, EmailTransport } from './notifications.types.js';

// Sends immediately (no queue) so the admin sees right away whether the settings work.
export class SendTestEmail {
  constructor(
    private readonly settings: EmailSettingsRepository,
    private readonly transport: EmailTransport,
    private readonly cipher: SecretCipher,
  ) {}

  async execute(input: { to: string }): Promise<void> {
    if (!EMAIL_PATTERN.test(input.to)) {
      throw new EmailSettingsInvalidError('to must be an email address');
    }
    const settings = await this.settings.get();
    if (!settings) {
      throw new EmailNotConfiguredError();
    }
    await sendWithSettings(
      this.transport,
      this.cipher,
      settings,
      input.to,
      {
        subject: 'Test email',
        text: 'Your email settings work.',
        html: '<p>Your email settings work.</p>',
      },
      {},
    );
  }
}
