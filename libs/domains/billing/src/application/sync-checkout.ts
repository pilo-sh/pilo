import type { SecretCipher } from '@pilo/encryption';
import { generateId } from '@pilo/ids';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BillingSubscription } from '../domain/billing-subscription.js';
import {
  BILLING_PURCHASE_ID_PREFIX,
  BILLING_SUBSCRIPTION_ID_PREFIX,
} from '../domain/billing.constants.js';
import { inTrial, subscriptionMrr } from '../domain/revenue.js';
import { providerFor } from './provider-for.js';
import { pricesOf, revenueEntries } from './revenue-journal.js';
import type { SubscriptionLifecycle } from './subscription-lifecycle.js';
import type { WebhookEvent } from '../domain/webhook-event.js';
import type {
  BillingProvidersRegistry,
  CatalogFulfilment,
  CatalogPrices,
  Clock,
  DiscountRepository,
  ProviderConfigurationRepository,
  SalesStore,
} from './billing.types.js';

// Handles CHECKOUT_UPDATED and CHECKOUT_PAYMENT_FAILED events in the worker. It re-reads the
// exact session at the provider of the configuration that received the event, converges the
// checkout, and on the transition to PAID records one BillingPurchase, then the catalog
// purchase of the sale's snapshot, then links them. Each step is idempotent, and no step takes
// a second connection under another's lock: a crash anywhere is completed by the retry.
export class SyncCheckout {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      store: SalesStore;
      catalog: CatalogFulfilment;
      lifecycle: SubscriptionLifecycle;
      prices: CatalogPrices;
      discounts: DiscountRepository;
      clock?: Clock;
    },
  ) {}

  async execute(event: WebhookEvent): Promise<void> {
    const { configurations, registry, cipher, store, catalog } = this.deps;
    const sessionId = event.externalObjectId;
    const organizationId = sessionId
      ? await store.organizationOfSession(event.providerConfigurationId, sessionId)
      : null;
    // A session Pilo did not create (another app on the same account): nothing to do.
    if (!sessionId || !organizationId) {
      return;
    }
    const configuration = await configurations.findById(event.providerConfigurationId);
    if (!configuration) {
      return;
    }
    const provider = providerFor(registry, cipher, configuration);
    const current = await provider.retrieveCheckout(sessionId);
    // A paid subscription session (or one a discount made free): its subscription as the
    // provider confirms it, read before billing's lock.
    const providerSubscription =
      current.paymentStatus !== 'UNPAID' && current.externalSubscriptionId
        ? await provider.retrieveSubscription(current.externalSubscriptionId)
        : null;
    const now = this.deps.clock?.() ?? new Date();
    // The price sold, for the MRR of a subscription that starts (read before billing's lock).
    const sold = providerSubscription
      ? await store.forOrganization(organizationId, (sales) =>
          sales.findCheckoutBySession(configuration.id, sessionId),
        )
      : null;
    const priceOf = await pricesOf(this.deps.prices, [sold?.toState().catalogPriceId]);
    // The discount the subscription starts with (its value and duration never change).
    const soldDiscountId = sold?.toState().discountId;
    const discount = soldDiscountId ? await this.deps.discounts.find(soldDiscountId) : null;

    // 1. Converge the checkout; on PAID, record the payment once, and its revenue.
    const settled = await store.forOrganization(organizationId, async (sales) => {
      const checkout = await sales.findCheckoutBySession(configuration.id, sessionId);
      if (!checkout) {
        return null;
      }
      checkout.converge(current, now);
      if (event.kind === 'CHECKOUT_PAYMENT_FAILED') {
        checkout.paymentFailed(now);
      }
      await sales.saveCheckout(checkout);
      if (checkout.status !== 'PAID') {
        return null;
      }
      if (checkout.mode === 'subscription') {
        const existing = await sales.subscriptionOfCheckout(checkout.id);
        if (existing) {
          return { kind: 'subscription' as const, checkout, subscription: existing };
        }
        if (!providerSubscription) {
          return null;
        }
        const subscription = BillingSubscription.started({
          id: generateId(BILLING_SUBSCRIPTION_ID_PREFIX),
          organizationId,
          checkoutId: checkout.id,
          providerConfigurationId: configuration.id,
          provider: providerSubscription,
          plan: {
            catalogPriceId: checkout.toState().catalogPriceId,
            quantity: checkout.toState().quantity,
          },
          discount: discount?.toState() ?? null,
          now,
        });
        await sales.insertSubscription(subscription);
        const sale = checkout.toState();
        const price = priceOf(sale.catalogPriceId);
        // A free trial starts without revenue: the subscription starts with its first paid period.
        const trial = inTrial(subscription.toState());
        await sales.recordRevenue(
          revenueEntries([
            {
              organizationId,
              providerConfigurationId: configuration.id,
              kind: trial ? 'TRIAL_STARTED' : 'SUBSCRIPTION_STARTED',
              billingSubscriptionId: subscription.id,
              billingPurchaseId: null,
              currency: sale.currency,
              // The first period, paid through the checkout, net of its tax (#437).
              collected: checkout.netAmount,
              tax: sale.taxAmount,
              mrrChange:
                price && price.currency === sale.currency
                  ? subscriptionMrr(price, subscription.toState())
                  : 0,
              externalInvoiceId: null,
              deduplicationKey: `${trial ? 'trial' : 'started'}:${subscription.id}`,
              occurredAt: now,
            },
          ]),
        );
        return { kind: 'subscription' as const, checkout, subscription };
      }
      const recorded = await sales.purchaseOfCheckout(checkout.id);
      if (recorded) {
        return { kind: 'purchase' as const, checkout, purchase: recorded };
      }
      const state = checkout.toState();
      const purchase = BillingPurchase.paid({
        id: generateId(BILLING_PURCHASE_ID_PREFIX),
        organizationId,
        checkoutId: checkout.id,
        providerConfigurationId: configuration.id,
        externalPaymentId: state.externalPaymentId!,
        amount: state.amount,
        currency: state.currency,
        paidAt: now,
      });
      await sales.insertPurchase(purchase);
      await sales.recordRevenue(
        revenueEntries([
          {
            organizationId,
            providerConfigurationId: configuration.id,
            kind: 'PURCHASE_PAID',
            billingSubscriptionId: null,
            billingPurchaseId: purchase.id,
            currency: state.currency,
            collected: checkout.netAmount,
            tax: state.taxAmount,
            mrrChange: 0,
            externalInvoiceId: null,
            deduplicationKey: `purchase:${purchase.id}`,
            occurredAt: now,
          },
        ]),
      );
      return { kind: 'purchase' as const, checkout, purchase };
    });
    if (!settled) {
      return;
    }
    if (settled.kind === 'subscription') {
      // The catalog subscription of the snapshot, for the provider's period.
      await this.deps.lifecycle.ensureCatalogStarted(organizationId, settled.subscription);
      return;
    }
    if (settled.purchase.catalogPurchaseId) {
      return;
    }

    // 2. The catalog purchase of the snapshot, idempotent per billing purchase.
    const sale = settled.checkout.toState();
    const { purchaseId } = await catalog.record({
      organizationId,
      revisionId: sale.productRevisionId,
      priceId: sale.catalogPriceId,
      quantity: sale.quantity,
      reference: settled.purchase.id,
    });

    // 3. Link them.
    await store.forOrganization(organizationId, async (sales) => {
      const purchase = await sales.purchaseOfCheckout(settled.checkout.id);
      if (purchase && !purchase.catalogPurchaseId) {
        purchase.recorded(purchaseId);
        await sales.savePurchase(purchase);
      }
    });
  }
}
