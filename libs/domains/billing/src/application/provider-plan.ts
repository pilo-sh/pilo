import { ProviderPriceNotMappedError } from '../domain/errors.js';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import type { BillingPlan, ProviderSubscription } from '../domain/billing.types.js';
import type { PriceMappingRepository } from './billing.types.js';

// The provider's current price as a catalog price, through the configuration's mappings. When
// identical catalog prices share the provider price, the one the subscription knows wins.
export async function providerPlan(
  mappings: PriceMappingRepository,
  providerConfigurationId: string,
  provider: ProviderSubscription,
  subscription: BillingSubscription | null,
): Promise<BillingPlan> {
  const candidates = await mappings.findByExternal(
    providerConfigurationId,
    provider.externalPriceId,
  );
  const known = new Set([
    subscription?.pendingChange?.catalogPriceId,
    subscription?.toState().catalogPriceId,
  ]);
  const mapping =
    candidates.find((candidate) => known.has(candidate.toState().catalogPriceId)) ?? candidates[0];
  if (!mapping) {
    // Visible in the inbox, retried once the price is mapped.
    throw new ProviderPriceNotMappedError(provider.externalPriceId);
  }
  return { catalogPriceId: mapping.toState().catalogPriceId, quantity: provider.quantity };
}
