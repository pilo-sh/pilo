import type { IdentitySettings } from '../domain/identity-settings.js';
import type { IdentitySettingsRepository } from './identity.types.js';

export class GetIdentitySettings {
  constructor(private readonly settings: IdentitySettingsRepository) {}

  execute(): Promise<IdentitySettings> {
    return this.settings.get();
  }
}
