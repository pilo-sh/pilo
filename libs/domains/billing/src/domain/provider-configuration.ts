import { CONFIGURATION_KEY_PATTERN, WEBHOOK_PATH_PREFIX } from './billing.constants.js';
import type {
  BillingProviderName,
  ProviderConfigurationState,
  ProviderMode,
} from './billing.types.js';
import { BillingInvalidError } from './errors.js';

// The SaaS's own account at its payment provider (ADR-009): Pilo never stands between them.
export class ProviderConfiguration {
  private constructor(private state: ProviderConfigurationState) {}

  static create(input: {
    id: string;
    key: string;
    provider: BillingProviderName;
    externalAccountId: string;
    apiSecret: string;
    webhookSecret: string;
    now: Date;
  }): ProviderConfiguration {
    if (!CONFIGURATION_KEY_PATTERN.test(input.key)) {
      throw new BillingInvalidError(
        'key must contain 2 to 50 lowercase letters, digits or `-`, starting with a letter or digit',
      );
    }
    return new ProviderConfiguration({
      ...input,
      active: true,
      createdAt: input.now,
      deactivatedAt: null,
    });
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
    return `${WEBHOOK_PATH_PREFIX}/${this.state.provider}/${this.state.key}`;
  }

  get provider(): BillingProviderName {
    return this.state.provider;
  }

  // The model follows from the provider: Stripe processes payments for the SaaS, which stays
  // the seller.
  get mode(): ProviderMode {
    return 'PAYMENT_PROCESSOR';
  }

  get apiSecret(): string {
    return this.state.apiSecret;
  }

  get webhookSecret(): string {
    return this.state.webhookSecret;
  }

  toState(): ProviderConfigurationState {
    return { ...this.state };
  }
}
