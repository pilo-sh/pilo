import type { BillingSettings } from '../domain/billing-settings.js';
import type { BillingSettingsRepository } from './billing.types.js';

export class GetBillingSettings {
  constructor(private readonly settings: BillingSettingsRepository) {}

  execute(): Promise<BillingSettings> {
    return this.settings.get();
  }
}
