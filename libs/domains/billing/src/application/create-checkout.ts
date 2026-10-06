import { generateId } from '@pilo-platform/ids';
import {
  BILLING_CUSTOMER_ID_PREFIX,
  CHECKOUT_ID_PLACEHOLDER,
  CHECKOUT_ID_PREFIX,
} from '../domain/billing.constants.js';
import { Checkout } from '../domain/checkout.js';
import { BillingNotConfiguredError, NotPayableError } from '../domain/errors.js';
import type { BillingAccess } from './billing-access.js';
import type { ProviderAccess } from './provider-access.js';
import type {
  BillingSettingsRepository,
  CatalogSales,
  Clock,
  CreateCheckoutInput,
  PriceMappingRepository,
  SalesStore,
} from './billing.types.js';

// Starts paying for a one-time price (a purchase, docs/BILLING.md § 5.1) or a recurring one (a
// subscription, § 5.2). The browser only names a catalog
// price; Platform resolves what is sold and freezes it in the checkout before the provider's
// session exists. Nothing is granted here: only a payment the provider confirms will.
export class CreateCheckout {
  constructor(
    private readonly deps: {
      access: BillingAccess;
      providers: ProviderAccess;
      settings: BillingSettingsRepository;
      mappings: PriceMappingRepository;
      catalog: CatalogSales;
      store: SalesStore;
      clock?: Clock;
    },
  ) {}

  async execute(input: CreateCheckoutInput): Promise<Checkout> {
    const { access, providers, settings, mappings, catalog, store } = this.deps;
    const person = await access.assertBillingManager(input.sessionToken, input.organizationId);
    const { successUrlTemplate, cancelUrlTemplate } = (await settings.get()).toState();
    if (!successUrlTemplate || !cancelUrlTemplate) {
      throw new BillingNotConfiguredError();
    }
    const { configuration, provider } = await providers.active();
    const sale = await catalog.prepare(input.organizationId, input.priceId);
    if (!sale.sellable) {
      throw new NotPayableError(sale.reason);
    }
    const mapping = await mappings.find(sale.priceId, configuration.id);
    if (!mapping) {
      throw new NotPayableError('PRICE_NOT_MAPPED');
    }
    const now = this.deps.clock?.() ?? new Date();
    const quantity = input.quantity ?? 1;
    const checkout = Checkout.open({
      id: generateId(CHECKOUT_ID_PREFIX),
      organizationId: input.organizationId,
      providerConfigurationId: configuration.id,
      accountId: person.accountId,
      mode: sale.type === 'recurring' ? 'subscription' : 'payment',
      sale: {
        catalogPriceId: sale.priceId,
        offerRevisionId: sale.revisionId,
        offerName: sale.offerName,
        externalPriceId: mapping.toState().externalPriceId,
        amount: sale.amount * quantity,
        currency: sale.currency,
        quantity,
      },
      now,
    });
    // The customer and the checkout exist before the provider's session: the session carries
    // the checkout id, never the other way round.
    const externalCustomerId = await store.forOrganization(input.organizationId, async (sales) => {
      await sales.insertCheckout(checkout);
      return (await sales.customer(configuration.id))?.externalCustomerId ?? null;
    });
    let customerId = externalCustomerId;
    try {
      if (!customerId) {
        const { externalCustomerId: created } = await provider.createCustomer({
          organizationId: input.organizationId,
          email: person.email,
        });
        // A concurrent checkout may have stored one first: keep it.
        customerId = (
          await store.forOrganization(input.organizationId, (sales) =>
            sales.insertCustomer({
              id: generateId(BILLING_CUSTOMER_ID_PREFIX),
              organizationId: input.organizationId,
              providerConfigurationId: configuration.id,
              externalCustomerId: created,
              email: person.email,
              createdAt: now,
            }),
          )
        ).externalCustomerId;
      }
      const session = await provider.createCheckout({
        mode: checkout.mode,
        externalCustomerId: customerId,
        externalPriceId: mapping.toState().externalPriceId,
        quantity,
        reference: checkout.id,
        successUrl: successUrlTemplate.replaceAll(CHECKOUT_ID_PLACEHOLDER, checkout.id),
        cancelUrl: cancelUrlTemplate.replaceAll(CHECKOUT_ID_PLACEHOLDER, checkout.id),
      });
      checkout.started(session.externalSessionId, session.url, now);
    } catch (error) {
      checkout.abandoned(now);
      await store.forOrganization(input.organizationId, (sales) => sales.saveCheckout(checkout));
      throw error;
    }
    await store.forOrganization(input.organizationId, (sales) => sales.saveCheckout(checkout));
    return checkout;
  }
}
