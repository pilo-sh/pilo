import type { SecretCipher } from '@pilo-platform/encryption';
import { generateId } from '@pilo-platform/ids';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BILLING_PURCHASE_ID_PREFIX } from '../domain/billing.constants.js';
import type { WebhookEvent } from '../domain/webhook-event.js';
import type {
  BillingProvidersRegistry,
  CatalogPurchases,
  Clock,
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
      catalog: CatalogPurchases;
      clock?: Clock;
    },
  ) {}

  async execute(event: WebhookEvent): Promise<void> {
    const { configurations, registry, cipher, store, catalog } = this.deps;
    const sessionId = event.externalObjectId;
    const organizationId = sessionId
      ? await store.organizationOfSession(event.providerConfigurationId, sessionId)
      : null;
    // A session Platform did not create (another app on the same account): nothing to do.
    if (!sessionId || !organizationId) {
      return;
    }
    const configuration = await configurations.findById(event.providerConfigurationId);
    if (!configuration) {
      return;
    }
    const provider = registry.create(configuration.provider, {
      apiSecret: cipher.decrypt(configuration.apiSecret),
      webhookSecret: cipher.decrypt(configuration.webhookSecret),
    });
    const current = await provider.retrieveCheckout(sessionId);
    const now = this.deps.clock?.() ?? new Date();

    // 1. Converge the checkout; on PAID, record the payment once.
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
      const recorded = await sales.purchaseOfCheckout(checkout.id);
      if (recorded) {
        return { checkout, purchase: recorded };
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
      return { checkout, purchase };
    });
    if (!settled || settled.purchase.catalogPurchaseId) {
      return;
    }

    // 2. The catalog purchase of the snapshot, idempotent per billing purchase.
    const sale = settled.checkout.toState();
    const { purchaseId } = await catalog.record({
      organizationId,
      revisionId: sale.offerRevisionId,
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
