import type { UsageSettings } from '../domain/usage-settings.js';
import type { Clock, UsageSettingsRepository } from './usage.types.js';

export class UpdateUsageSettings {
  constructor(
    private readonly settings: UsageSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { unitName: string }): Promise<UsageSettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
