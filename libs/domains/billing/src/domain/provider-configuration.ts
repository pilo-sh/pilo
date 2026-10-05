import type {
  BillingProviderName,
  ProviderConfigurationState,
  ProviderMode,
} from './billing.types.js';

// The SaaS's own account at its payment provider (ADR-009): Pilo never stands between them.
export class ProviderConfiguration {
  private constructor(private state: ProviderConfigurationState) {}

  static create(input: {
    id: string;
    provider: BillingProviderName;
    externalAccountId: string;
    apiSecret: string;
    webhookSecret: string;
    now: Date;
  }): ProviderConfiguration {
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
