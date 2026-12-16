import {
  CONFIGURATION_KEY_PATTERN,
  PRICE_TAX_BEHAVIORS,
  TAX_HANDLINGS,
  WEBHOOK_PATH_PREFIX,
} from './billing.constants.js';
import type {
  BillingProviderName,
  PriceTaxBehavior,
  ProviderConfigurationState,
  ProviderConfigurationStatus,
  ProviderMode,
  ProviderPriceTaxBehavior,
  SaleTax,
  TaxHandling,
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
    webhookUrl: string | null;
    now: Date;
  }): ProviderConfiguration {
    ProviderConfiguration.assertKey(input.key);
    return new ProviderConfiguration({
      ...input,
      active: true,
      createdAt: input.now,
      deactivatedAt: null,
      retiredAt: null,
      // A new account starts without tax handling: what it has set up is its own (ADR-023).
      taxHandling: 'none',
      priceTaxBehavior: null,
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

  // The full address registered at the provider; null when registered by hand or unknown.
  get webhookUrl(): string | null {
    return this.state.webhookUrl;
  }

  get webhookSource(): WebhookSource {
    return this.state.webhookEndpointId === null ? 'MANUAL' : 'CREATED';
  }

  get provider(): BillingProviderName {
    return this.state.provider;
  }

  // Who sells: the SaaS, whose payments the provider processes, unless the configuration makes
  // the provider the merchant of record of its new checkouts (ADR-023).
  get mode(): ProviderMode {
    return this.state.taxHandling === 'merchant_of_record'
      ? 'MERCHANT_OF_RECORD'
      : 'PAYMENT_PROCESSOR';
  }

  // What its new checkouts ask of the provider about tax.
  get tax(): SaleTax {
    return {
      taxHandling: this.state.taxHandling,
      priceTaxBehavior: this.state.priceTaxBehavior,
    };
  }

  // What a provider price must say about tax to be sold by this configuration; null: anything
  // (no tax is asked of the provider, so the price's own tax behaviour has no effect).
  get requiredTaxBehavior(): ProviderPriceTaxBehavior | null {
    return this.state.priceTaxBehavior;
  }

  // New checkouts only: a subscription keeps what its checkout asked of the provider.
  setTaxHandling(input: {
    taxHandling: TaxHandling;
    priceTaxBehavior: PriceTaxBehavior | null;
  }): void {
    if (this.state.retiredAt) {
      throw new ConfigurationRetiredError();
    }
    this.state = { ...this.state, ...ProviderConfiguration.assertTax(input) };
  }

  // `none` asks nothing of the provider and says nothing of prices; the other two say whether
  // tax is added to the catalog's prices or included in them.
  static assertTax(input: {
    taxHandling: TaxHandling;
    priceTaxBehavior: PriceTaxBehavior | null;
  }): SaleTax {
    if (!TAX_HANDLINGS.includes(input.taxHandling)) {
      throw new BillingInvalidError(`taxHandling must be one of ${TAX_HANDLINGS.join(', ')}`);
    }
    if (input.taxHandling === 'none') {
      if (input.priceTaxBehavior !== null) {
        throw new BillingInvalidError('priceTaxBehavior is given only with a tax handling');
      }
      return { taxHandling: 'none', priceTaxBehavior: null };
    }
    if (input.priceTaxBehavior === null || !PRICE_TAX_BEHAVIORS.includes(input.priceTaxBehavior)) {
      throw new BillingInvalidError(
        `priceTaxBehavior must be one of ${PRICE_TAX_BEHAVIORS.join(', ')} with ${input.taxHandling}`,
      );
    }
    return { taxHandling: input.taxHandling, priceTaxBehavior: input.priceTaxBehavior };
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
  // deleted the webhook endpoint Pilo created.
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
