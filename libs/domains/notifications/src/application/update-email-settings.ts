import type { SecretCipher } from '@pilo/encryption';
import { EmailSettings } from '../domain/email-settings.js';
import { EmailSettingsInvalidError } from '../domain/errors.js';
import { SMTP_PASSWORD_MAX_LENGTH } from '../domain/notifications.constants.js';
import type {
  Clock,
  EmailSettingsRepository,
  SmtpDestinations,
  UpdateEmailSettingsInput,
} from './notifications.types.js';

export class UpdateEmailSettings {
  constructor(
    private readonly settings: EmailSettingsRepository,
    private readonly cipher: SecretCipher,
    private readonly destinations: SmtpDestinations,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateEmailSettingsInput): Promise<EmailSettings> {
    const current = await this.settings.get();
    const { smtpPassword, ...values } = input;
    const settings = EmailSettings.configure({
      ...values,
      encryptedSmtpPassword: this.encryptedPassword(smtpPassword, current),
      now: this.clock(),
    });
    // After the shape of the settings: a server the instance may not connect to is not saved.
    await this.destinations.assertAllowed(values.smtpHost, values.smtpPort);
    await this.settings.save(settings);
    return settings;
  }

  private encryptedPassword(
    password: string | null | undefined,
    current: EmailSettings | null,
  ): string | null {
    if (password === undefined) {
      return current?.encryptedSmtpPassword ?? null;
    }
    if (password === null) {
      return null;
    }
    if (password.length === 0 || password.length > SMTP_PASSWORD_MAX_LENGTH) {
      throw new EmailSettingsInvalidError('smtpPassword is invalid');
    }
    return this.cipher.encrypt(password);
  }
}
