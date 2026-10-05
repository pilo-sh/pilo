import type { BillingProvider, BillingProvidersRegistry } from '../application/billing.types.js';
import { BILLING_PROVIDERS } from '../domain/billing.constants.js';
import type { BillingProviderName } from '../domain/billing.types.js';
import { StripeBillingProvider } from './stripe/stripe-billing-provider.js';

// The adapters Platform ships; the instance's configuration chooses one.
export class ShippedBillingProviders implements BillingProvidersRegistry {
  supports(provider: string): provider is BillingProviderName {
    return (BILLING_PROVIDERS as readonly string[]).includes(provider);
  }

  create(
    provider: BillingProviderName,
    secrets: { apiSecret: string; webhookSecret: string },
  ): BillingProvider {
    switch (provider) {
      case 'stripe':
        return new StripeBillingProvider(secrets.apiSecret, secrets.webhookSecret);
    }
  }
}
