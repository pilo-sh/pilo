import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import type {
  ProviderConfigurationUsage,
  ProviderConfigurationView,
  ProviderView,
} from './billing.types.js';

// What may be read about the configuration: never the secrets.
export function toProviderView(configuration: ProviderConfiguration | null): ProviderView {
  if (!configuration) {
    return {
      configured: false,
      id: null,
      key: null,
      webhookPath: null,
      webhookUrl: null,
      provider: null,
      mode: null,
      externalAccountId: null,
      accountName: null,
      livemode: null,
      webhookSource: null,
      taxHandling: null,
      priceTaxBehavior: null,
    };
  }
  return {
    configured: true,
    id: configuration.id,
    key: configuration.key,
    webhookPath: configuration.webhookPath,
    webhookUrl: configuration.webhookUrl,
    provider: configuration.provider,
    mode: configuration.mode,
    externalAccountId: configuration.toState().externalAccountId,
    accountName: configuration.toState().accountName,
    livemode: configuration.toState().livemode,
    webhookSource: configuration.webhookSource,
    ...configuration.tax,
  };
}

export function toProviderConfigurationView(
  configuration: ProviderConfiguration,
  usage: ProviderConfigurationUsage,
): ProviderConfigurationView {
  const state = configuration.toState();
  return {
    id: state.id,
    key: state.key,
    status: configuration.status,
    webhookPath: configuration.webhookPath,
    webhookUrl: configuration.webhookUrl,
    provider: state.provider,
    mode: configuration.mode,
    externalAccountId: state.externalAccountId,
    accountName: state.accountName,
    livemode: state.livemode,
    webhookSource: configuration.webhookSource,
    ...configuration.tax,
    usage,
    createdAt: state.createdAt,
    deactivatedAt: state.deactivatedAt,
    retiredAt: state.retiredAt,
  };
}
