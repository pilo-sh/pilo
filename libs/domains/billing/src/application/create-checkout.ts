import { generateId } from '@pilo/ids';
import {
  BILLING_CUSTOMER_ID_PREFIX,
  CHECKOUT_ID_PLACEHOLDER,
  CHECKOUT_ID_PREFIX,
  COUPON_MAPPING_ID_PREFIX,
  REDEMPTION_ID_PREFIX,
} from '../domain/billing.constants.js';
import type { CheckoutLinkState, PromotionSale } from '../domain/billing.types.js';
import { Checkout } from '../domain/checkout.js';
import type { Discount } from '../domain/discount.js';
import {
  BillingInvalidError,
  BillingNotConfiguredError,
  CheckoutLinkNotFoundError,
  CheckoutLinkUnusableError,
  NotPayableError,
  PromotionCodeInvalidError,
} from '../domain/errors.js';
import type { PromotionCode } from '../domain/promotion-code.js';
import { discountAmountOf, promotionRefusal } from '../domain/promotion.js';
import type { BillingAccess } from './billing-access.js';
import type { ProviderAccess } from './provider-access.js';
import type {
  BillingProvider,
  BillingSettingsRepository,
  CatalogSales,
  CheckoutLinkRepository,
  Clock,
  CreateCheckoutInput,
  DiscountRepository,
  PriceMappingRepository,
  SalesStore,
} from './billing.types.js';

// Starts paying for a one-time price (a purchase, docs/BILLING.md § 5.1) or a recurring one (a
// subscription, § 5.2). The browser only names a catalog
// price; Pilo resolves what is sold and freezes it in the checkout before the provider's
// session exists, with the discount of a promotion code it validated (ADR-017). Nothing is
// granted here: only a payment the provider confirms will.
export class CreateCheckout {
  constructor(
    private readonly deps: {
      access: BillingAccess;
      providers: ProviderAccess;
      settings: BillingSettingsRepository;
      mappings: PriceMappingRepository;
      catalog: CatalogSales;
      store: SalesStore;
      discounts: DiscountRepository;
      links: CheckoutLinkRepository;
      clock?: Clock;
    },
  ) {}

  async execute(input: CreateCheckoutInput): Promise<Checkout> {
    const { access, providers, settings, mappings, catalog, store } = this.deps;
    const person = await access.assertBillingManager(input.sessionToken, input.organizationId);
    const now = this.deps.clock?.() ?? new Date();
    const link = input.checkoutLink === undefined ? null : await this.link(input.checkoutLink, now);
    const priceId = link?.catalogPriceId ?? input.priceId;
    if (priceId === undefined) {
      throw new BillingInvalidError('Give priceId or checkoutLink');
    }
    // A link's own return addresses replace the instance's (ADR-017 § 4).
    const instance = (await settings.get()).toState();
    const successUrlTemplate = link?.successUrlTemplate ?? instance.successUrlTemplate;
    const cancelUrlTemplate = link?.cancelUrlTemplate ?? instance.cancelUrlTemplate;
    if (!successUrlTemplate || !cancelUrlTemplate) {
      throw new BillingNotConfiguredError();
    }
    const { configuration, provider } = await providers.active();
    const sale = await catalog.prepare(input.organizationId, priceId, link !== null);
    if (!sale.sellable) {
      throw new NotPayableError(sale.reason);
    }
    const mapping = await mappings.find(sale.priceId, configuration.id);
    if (!mapping) {
      throw new NotPayableError('PRICE_NOT_MAPPED');
    }
    // The provider's price must carry the tax behaviour the configuration sells with (#437):
    // the buyer would otherwise be charged another amount than the setting says.
    if (!mapping.satisfies(configuration.requiredTaxBehavior)) {
      throw new NotPayableError('PRICE_TAX_BEHAVIOR_MISMATCH');
    }
    const quantity = input.quantity ?? link?.quantity ?? 1;
    const mode = sale.type === 'recurring' ? 'subscription' : 'payment';
    const subtotal = sale.amount * quantity;
    // A free trial charges nothing now; the card is collected for its first paid period (#240).
    // The application may skip it, when it grants trials its own way (#481).
    const trialDays = mode === 'subscription' && input.skipTrial !== true ? sale.trialDays : null;
    const promotionSale: PromotionSale = {
      productId: sale.productId,
      currency: sale.currency,
      subtotal,
      mode,
      trial: trialDays !== null,
    };
    // The code the buyer typed, else the one the link applies in advance.
    const typed = input.promotionCode;
    const code =
      typed !== undefined
        ? this.deps.discounts.findCodeByText(typed)
        : link?.promotionCodeId
          ? this.deps.discounts.findCode(link.promotionCodeId)
          : null;
    const promotion = code === null ? null : await this.promotion(await code, promotionSale, now);
    const discountAmount =
      promotion && trialDays === null
        ? discountAmountOf(promotion.discount.toState(), subtotal)
        : 0;
    const checkout = Checkout.open({
      id: generateId(CHECKOUT_ID_PREFIX),
      organizationId: input.organizationId,
      providerConfigurationId: configuration.id,
      accountId: person.accountId,
      mode,
      sale: {
        catalogPriceId: sale.priceId,
        productRevisionId: sale.revisionId,
        productName: sale.productName,
        externalPriceId: mapping.toState().externalPriceId,
        amount: trialDays === null ? subtotal - discountAmount : 0,
        currency: sale.currency,
        quantity,
        interval: mode === 'subscription' ? sale.interval : null,
        intervalCount: mode === 'subscription' ? sale.intervalCount : null,
        discountId: promotion?.discount.id ?? null,
        promotionCodeId: promotion?.code.id ?? null,
        promotionCode: promotion?.code.toState().code ?? null,
        discountAmount,
        trialDays,
        ...configuration.tax,
      },
      now,
    });
    // The customer and the checkout exist before the provider's session: the session carries
    // the checkout id, never the other way round.
    const externalCustomerId = await store.forOrganization(input.organizationId, async (sales) => {
      if (promotion) {
        // Checked again under the discount's lock, now with its redemptions: the last place
        // goes to one checkout only.
        const locked = await sales.lockPromotion(promotion.discount.id, promotion.code.id);
        const refusal = locked
          ? promotionRefusal({ ...locked, sale: promotionSale, now })
          : 'NOT_FOUND';
        if (refusal) {
          throw new PromotionCodeInvalidError(refusal);
        }
        await sales.insertCheckout(checkout);
        await sales.insertRedemption({
          id: generateId(REDEMPTION_ID_PREFIX),
          discountId: promotion.discount.id,
          promotionCodeId: promotion.code.id,
          checkoutId: checkout.id,
          organizationId: input.organizationId,
          status: 'RESERVED',
          createdAt: now,
          updatedAt: now,
        });
      } else {
        await sales.insertCheckout(checkout);
      }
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
      const externalCouponId = promotion
        ? await this.coupon(provider, configuration.id, promotion.discount, now)
        : null;
      const session = await provider.createCheckout({
        mode: checkout.mode,
        externalCustomerId: customerId,
        externalPriceId: mapping.toState().externalPriceId,
        externalCouponId,
        quantity,
        trialDays,
        reference: checkout.id,
        successUrl: successUrlTemplate.replaceAll(CHECKOUT_ID_PLACEHOLDER, checkout.id),
        cancelUrl: cancelUrlTemplate.replaceAll(CHECKOUT_ID_PLACEHOLDER, checkout.id),
        tax: configuration.tax.taxHandling,
        // A merchant of record is the seller and issues its own invoices (#509).
        invoice:
          checkout.mode === 'payment' &&
          instance.oneTimePurchaseInvoices &&
          configuration.tax.taxHandling !== 'merchant_of_record'
            ? instance.invoiceIssuer
            : null,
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

  // A link that may start a checkout now, by its token.
  private async link(token: string, now: Date): Promise<CheckoutLinkState> {
    const link = await this.deps.links.findByToken(token);
    if (!link) {
      throw new CheckoutLinkNotFoundError();
    }
    const refusal = link.refusal(now);
    if (refusal) {
      throw new CheckoutLinkUnusableError(refusal);
    }
    return link.toState();
  }

  // The code and its discount, refused early on every rule but the limits.
  private async promotion(
    code: PromotionCode | null,
    sale: PromotionSale,
    now: Date,
  ): Promise<{ discount: Discount; code: PromotionCode }> {
    const { discounts } = this.deps;
    const discount = code ? await discounts.find(code.discountId) : null;
    if (!code || !discount) {
      throw new PromotionCodeInvalidError('NOT_FOUND');
    }
    const refusal = promotionRefusal({
      discount: discount.toState(),
      code: code.toState(),
      sale,
      usage: null,
      now,
    });
    if (refusal) {
      throw new PromotionCodeInvalidError(refusal);
    }
    return { discount, code };
  }

  // The provider's coupon of the discount in this configuration, created at its first use.
  private async coupon(
    provider: BillingProvider,
    providerConfigurationId: string,
    discount: Discount,
    now: Date,
  ): Promise<string> {
    const { discounts } = this.deps;
    const known = await discounts.coupon(discount.id, providerConfigurationId);
    if (known) {
      return known;
    }
    const { externalCouponId } = await provider.ensureCoupon(discount.toState());
    return discounts.insertCoupon({
      id: generateId(COUPON_MAPPING_ID_PREFIX),
      discountId: discount.id,
      providerConfigurationId,
      externalCouponId,
      createdAt: now,
    });
  }
}
