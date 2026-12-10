import type { ProviderTaxStatus, SaleTax } from '../domain/billing.types.js';
import {
  ProviderCredentialsInsufficientError,
  ProviderUnavailableError,
  TaxBehaviorConflictError,
  TaxNotConfiguredAtProviderError,
} from '../domain/errors.js';
import type { PriceMapping } from '../domain/price-mapping.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import type { ProviderAccess } from './provider-access.js';
import { assertSellableTaxCode, productTaxCode, publishPrice } from './publish-price.js';
import type {
  BillingProvider,
  CatalogPublications,
  Clock,
  ProviderConfigurationRepository,
  PublicationStores,
  SetTaxHandlingInput,
  TaxHandlingView,
} from './billing.types.js';

// How the active provider configuration handles tax on its new checkouts (#437, ADR-023).
// Existing subscriptions are never touched: each keeps what its checkout asked of the provider.
export class TaxHandlingSettings {
  constructor(
    private readonly deps: PublicationStores & {
      access: ProviderAccess;
      configurations: ProviderConfigurationRepository;
      catalog: CatalogPublications;
      clock?: Clock;
    },
  ) {}

  async get(): Promise<TaxHandlingView> {
    const { configuration, provider } = await this.deps.access.active();
    return this.view(configuration, await readableTaxStatus(provider));
  }

  async set(input: SetTaxHandlingInput): Promise<TaxHandlingView> {
    const { configuration, provider } = await this.deps.access.active();
    const tax = ProviderConfiguration.assertTax({
      taxHandling: input.taxHandling,
      priceTaxBehavior: input.priceTaxBehavior ?? null,
    });
    // Asked before anything changes: a setting the account cannot honour would only fail later,
    // at the buyer's checkout.
    const status =
      tax.taxHandling === 'provider_tax'
        ? await provider.taxStatus()
        : await readableTaxStatus(provider);
    if (tax.taxHandling === 'provider_tax' && status.state === 'NOT_CONFIGURED') {
      throw new TaxNotConfiguredAtProviderError(status.missing);
    }
    await this.assertPublishedTaxCodes(configuration, provider, tax);
    const conflicting = await this.conflicting(configuration, provider, tax);
    if (conflicting.length > 0) {
      if (!input.republish) {
        throw new TaxBehaviorConflictError(
          conflicting.map((mapping) => mapping.toState().catalogPriceId),
        );
      }
      await this.republish(configuration, provider, tax, conflicting);
    }
    configuration.setTaxHandling(tax);
    await this.deps.configurations.save(configuration);
    return this.view(configuration, status);
  }

  // The mappings that say something else about tax than the handling requires. A linked price
  // whose tax behaviour Pilo never read, or that said nothing, is read again first: the admin
  // may have set it at the provider since.
  private async conflicting(
    configuration: ProviderConfiguration,
    provider: BillingProvider,
    tax: SaleTax,
  ): Promise<PriceMapping[]> {
    const required = tax.priceTaxBehavior;
    const mappings = await this.deps.mappings.list(configuration.id);
    if (required === null) {
      return [];
    }
    const conflicting: PriceMapping[] = [];
    for (const mapping of mappings) {
      const state = mapping.toState();
      let taxBehavior = state.taxBehavior;
      if (state.origin === 'MANUAL' && (taxBehavior === null || taxBehavior === 'unspecified')) {
        // One provider call after the other.
        // oxlint-disable-next-line no-await-in-loop
        const price = await provider.retrievePrice(state.externalPriceId);
        if (price && price.taxBehavior !== taxBehavior) {
          taxBehavior = price.taxBehavior;
          // oxlint-disable-next-line no-await-in-loop
          await this.deps.mappings.saveTaxBehavior(
            state.catalogPriceId,
            state.providerConfigurationId,
            taxBehavior,
          );
        }
      }
      if (taxBehavior !== required) {
        conflicting.push(mapping);
      }
    }
    return conflicting;
  }

  // Each conflicting price gets a provider price Pilo creates with the new tax behaviour; the
  // one it replaces stays a retired mapping, for the subscriptions billed with it. A price the
  // catalog no longer offers is left as it is: it cannot be sold, and its mapping is refused
  // at checkout should the catalog offer it again.
  private async republish(
    configuration: ProviderConfiguration,
    provider: BillingProvider,
    tax: SaleTax,
    conflicting: PriceMapping[],
  ): Promise<void> {
    const now = this.deps.clock?.() ?? new Date();
    for (const mapping of conflicting) {
      const { catalogPriceId } = mapping.toState();
      // One provider call after the other.
      // oxlint-disable-next-line no-await-in-loop
      const product = await this.deps.catalog.productOfPrice(catalogPriceId);
      const price = product?.prices.find((candidate) => candidate.priceId === catalogPriceId);
      if (product?.active && price?.active) {
        // oxlint-disable-next-line no-await-in-loop
        await publishPrice(
          this.deps,
          { configuration, provider, tax, replaceManual: true, now },
          product,
          price,
        );
      }
    }
  }

  // With the provider as merchant of record, every product Pilo published in the configuration
  // must already carry a tax code the provider accepts for it.
  private async assertPublishedTaxCodes(
    configuration: ProviderConfiguration,
    provider: BillingProvider,
    tax: SaleTax,
  ): Promise<void> {
    if (tax.taxHandling !== 'merchant_of_record') {
      return;
    }
    const published = await this.deps.products.list(configuration.id);
    const codes = await Promise.all(
      published.map((product) =>
        productTaxCode(this.deps.taxCodes, configuration, product.catalogProductId),
      ),
    );
    for (const [index, product] of published.entries()) {
      assertSellableTaxCode(provider, tax, product.catalogProductId, codes[index] ?? null);
    }
  }

  private async view(
    configuration: ProviderConfiguration,
    provider: ProviderTaxStatus,
  ): Promise<TaxHandlingView> {
    const mappings = await this.deps.mappings.list(configuration.id);
    return {
      providerConfigurationId: configuration.id,
      ...configuration.tax,
      provider,
      conflictingPriceIds: mappings
        .filter((mapping) => !mapping.satisfies(configuration.requiredTaxBehavior))
        .map((mapping) => mapping.toState().catalogPriceId),
    };
  }
}

// For a read: a provider out of reach, or a key that may not read tax settings, is an unknown
// status, never a failed page.
async function readableTaxStatus(provider: BillingProvider): Promise<ProviderTaxStatus> {
  try {
    return await provider.taxStatus();
  } catch (error) {
    if (
      error instanceof ProviderUnavailableError ||
      error instanceof ProviderCredentialsInsufficientError
    ) {
      return { state: 'UNKNOWN', missing: [] };
    }
    throw error;
  }
}
