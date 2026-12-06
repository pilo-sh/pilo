import type { EarlyAccessSettings } from '../domain/early-access-settings.js';
import type { Clock, EarlyAccessSettingsRepository } from './early-access.types.js';

export class UpdateEarlyAccessSettings {
  constructor(
    private readonly settings: EarlyAccessSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  // signUpUrl left out keeps the current one.
  async execute(input: {
    referralUrlTemplate: string | null;
    signUpUrl?: string | null;
  }): Promise<EarlyAccessSettings> {
    const settings = await this.settings.get();
    const now = this.clock();
    settings.changeReferralUrlTemplate(input.referralUrlTemplate, now);
    if (input.signUpUrl !== undefined) {
      settings.changeSignUpUrl(input.signUpUrl, now);
    }
    await this.settings.save(settings);
    return settings;
  }
}
