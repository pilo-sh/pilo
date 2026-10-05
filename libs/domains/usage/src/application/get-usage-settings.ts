import type { UsageSettings } from '../domain/usage-settings.js';
import type { UsageSettingsRepository } from './usage.types.js';

export class GetUsageSettings {
  constructor(private readonly settings: UsageSettingsRepository) {}

  execute(): Promise<UsageSettings> {
    return this.settings.get();
  }
}
