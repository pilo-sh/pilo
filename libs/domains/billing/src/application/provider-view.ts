import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import type { ProviderView } from './billing.types.js';

// What may be read about the configuration, Pilo included: never the secrets.
export function toProviderView(configuration: ProviderConfiguration | null): ProviderView {
  if (!configuration) {
    return {
      configured: false,
      id: null,
      key: null,
      webhookPath: null,
      provider: null,
      mode: null,
      externalAccountId: null,
      accountName: null,
      livemode: null,
      webhookSource: null,
    };
  }
  return {
    configured: true,
    id: configuration.id,
    key: configuration.key,
    webhookPath: configuration.webhookPath,
    provider: configuration.provider,
    mode: configuration.mode,
    externalAccountId: configuration.toState().externalAccountId,
    accountName: configuration.toState().accountName,
    livemode: configuration.toState().livemode,
    webhookSource: configuration.webhookSource,
  };
}
