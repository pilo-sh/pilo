import type { ContactSettings } from '../domain/contact-settings.js';
import type { ContactSettingsRepository } from './contact.types.js';

export class GetContactSettings {
  constructor(private readonly settings: ContactSettingsRepository) {}

  execute(): Promise<ContactSettings> {
    return this.settings.get();
  }
}
