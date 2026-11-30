import type {
  BillingProvider,
  BillingProvidersRegistry,
  ProviderCredentials,
} from '../application/billing.types.js';
import { BILLING_PROVIDERS } from '../domain/billing.constants.js';
import type { BillingProviderName } from '../domain/billing.types.js';
import { StripeBillingProvider } from './stripe/stripe-billing-provider.js';

// The providers Platform ships, in its own process (ADR-016).
export class InProcessBillingProviders implements BillingProvidersRegistry {
  supports(provider: string): provider is BillingProviderName {
    return (BILLING_PROVIDERS as readonly string[]).includes(provider);
  }

  create(_provider: BillingProviderName, credentials: ProviderCredentials): BillingProvider {
    return new StripeBillingProvider(credentials);
  }
}
