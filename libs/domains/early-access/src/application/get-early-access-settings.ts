import type { EarlyAccessSettings } from '../domain/early-access-settings.js';
import type { EarlyAccessSettingsRepository } from './early-access.types.js';

export class GetEarlyAccessSettings {
  constructor(private readonly settings: EarlyAccessSettingsRepository) {}

  execute(): Promise<EarlyAccessSettings> {
    return this.settings.get();
  }
}
