import { CONFIGURATION_KEY_PATTERN, WEBHOOK_PATH_PREFIX } from './billing.constants.js';
import type {
  BillingProviderName,
  ProviderConfigurationState,
  ProviderConfigurationStatus,
  ProviderMode,
  WebhookSource,
} from './billing.types.js';
import {
  BillingInvalidError,
  ConfigurationActiveError,
  ConfigurationRetiredError,
} from './errors.js';

// The SaaS's own account at its payment provider (ADR-009): Pilo never stands between them.
export class ProviderConfiguration {
  private constructor(private state: ProviderConfigurationState) {}

  static create(input: {
    id: string;
    key: string;
    provider: BillingProviderName;
    externalAccountId: string;
    accountName: string | null;
    livemode: boolean;
    apiSecret: string;
    webhookSecret: string;
    webhookEndpointId: string | null;
    now: Date;
  }): ProviderConfiguration {
    ProviderConfiguration.assertKey(input.key);
    return new ProviderConfiguration({
      ...input,
      active: true,
      createdAt: input.now,
      deactivatedAt: null,
      retiredAt: null,
    });
  }

  // Checked before anything is created at the provider: the key is part of the webhook address.
  static assertKey(key: string): void {
    if (!CONFIGURATION_KEY_PATTERN.test(key)) {
      throw new BillingInvalidError(
        'key must contain 2 to 50 lowercase letters, digits or `-`, starting with a letter or digit',
      );
    }
  }

  // Where the provider sends a configuration's events, on the instance's own host.
  static webhookPathFor(provider: BillingProviderName, key: string): string {
    return `${WEBHOOK_PATH_PREFIX}/${provider}/${key}`;
  }

  static restore(state: ProviderConfigurationState): ProviderConfiguration {
    return new ProviderConfiguration({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get key(): string {
    return this.state.key;
  }

  // Where the provider sends this configuration's events, on the instance's own host.
  get webhookPath(): string {
    return ProviderConfiguration.webhookPathFor(this.state.provider, this.state.key);
  }

  get webhookSource(): WebhookSource {
    return this.state.webhookEndpointId === null ? 'MANUAL' : 'CREATED';
  }

  get provider(): BillingProviderName {
    return this.state.provider;
  }

  // The model follows from the provider: Stripe processes payments for the SaaS, which stays
  // the seller.
  get mode(): ProviderMode {
    return 'PAYMENT_PROCESSOR';
  }

  get status(): ProviderConfigurationStatus {
    if (this.state.retiredAt) {
      return 'RETIRED';
    }
    return this.state.active ? 'ACTIVE' : 'DISCONNECTED';
  }

  // The ciphertexts, as long as the configuration is not retired.
  get secrets(): { apiSecret: string; webhookSecret: string } {
    const { apiSecret, webhookSecret } = this.state;
    if (apiSecret === null || webhookSecret === null) {
      throw new ConfigurationRetiredError();
    }
    return { apiSecret, webhookSecret };
  }

  // Stops new payments; the configuration keeps its obligations and its webhook endpoint.
  disconnect(now: Date): void {
    if (this.state.active) {
      this.state.active = false;
      this.state.deactivatedAt = now;
    }
  }

  // Erases the secrets; the caller has checked that no financial relation uses it (ADR-009) and
  // deleted the webhook endpoint Platform created.
  retire(now: Date): void {
    if (this.state.active) {
      throw new ConfigurationActiveError();
    }
    if (this.state.retiredAt) {
      return;
    }
    this.state.apiSecret = null;
    this.state.webhookSecret = null;
    this.state.retiredAt = now;
  }

  toState(): ProviderConfigurationState {
    return { ...this.state };
  }
}
