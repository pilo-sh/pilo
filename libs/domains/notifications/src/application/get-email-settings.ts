import type { EmailSettings } from '../domain/email-settings.js';
import type { EmailSettingsRepository } from './notifications.types.js';

export class GetEmailSettings {
  constructor(private readonly settings: EmailSettingsRepository) {}

  execute(): Promise<EmailSettings | null> {
    return this.settings.get();
  }
}
