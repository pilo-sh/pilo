import type { EarlyAccessSettings } from '../domain/early-access-settings.js';
import type { Clock, EarlyAccessSettingsRepository } from './early-access.types.js';

export class UpdateEarlyAccessSettings {
  constructor(
    private readonly settings: EarlyAccessSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { referralUrlTemplate: string | null }): Promise<EarlyAccessSettings> {
    const settings = await this.settings.get();
    settings.changeReferralUrlTemplate(input.referralUrlTemplate, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
