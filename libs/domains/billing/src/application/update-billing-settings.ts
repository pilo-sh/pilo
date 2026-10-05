import type { BillingSettings } from '../domain/billing-settings.js';
import type { BillingSettingsInput } from '../domain/billing.types.js';
import type { BillingSettingsRepository, Clock } from './billing.types.js';

// Settings left out keep their value.
export class UpdateBillingSettings {
  constructor(
    private readonly settings: BillingSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: BillingSettingsInput): Promise<BillingSettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
