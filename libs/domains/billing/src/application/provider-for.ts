import type { SecretCipher } from '@pilo-platform/encryption';
import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import type { BillingProvider, BillingProvidersRegistry } from './billing.types.js';

// The adapter of one configuration, active or disconnected (a retired one has no secret left): its customers' events and subscriptions are
// always handled with the account they belong to.
export function providerFor(
  registry: BillingProvidersRegistry,
  cipher: SecretCipher,
  configuration: ProviderConfiguration,
): BillingProvider {
  const { apiSecret, webhookSecret } = configuration.secrets;
  return registry.create(configuration.provider, {
    apiSecret: cipher.decrypt(apiSecret),
    webhookSecret: cipher.decrypt(webhookSecret),
  });
}
