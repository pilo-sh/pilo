import type { ContactSettings } from '../domain/contact-settings.js';
import type { Clock, ContactSettingsRepository } from './contact.types.js';

export class UpdateContactSettings {
  constructor(
    private readonly settings: ContactSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { notificationRecipients: string[] }): Promise<ContactSettings> {
    const settings = await this.settings.get();
    settings.changeNotificationRecipients(input.notificationRecipients, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
