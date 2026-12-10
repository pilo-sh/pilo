import { describe, expect, it } from 'vitest';
import type { ProviderCheckout } from './billing.types.js';
import { Checkout } from './checkout.js';
import { CheckoutMismatchError } from './errors.js';
import { discountAmountOf } from './promotion.js';

const now = new Date('2026-12-03T10:00:00Z');

function discounted(discountAmount: number) {
  const checkout = Checkout.open({
    id: 'chk_1',
    organizationId: 'org_1',
    providerConfigurationId: 'bpc_1',
    accountId: 'usr_1',
    mode: 'payment',
    sale: {
      catalogPriceId: 'prc_1',
      productRevisionId: 'prv_1',
      productName: 'Pack',
      externalPriceId: 'price_1',
      amount: 999 - discountAmount,
      currency: 'EUR',
      quantity: 1,
      discountId: discountAmount > 0 ? 'dsc_1' : null,
      promotionCodeId: discountAmount > 0 ? 'pco_1' : null,
      promotionCode: discountAmount > 0 ? 'HALF' : null,
      discountAmount,
      trialDays: null,
      taxHandling: 'none',
      priceTaxBehavior: null,
      interval: null,
      intervalCount: null,
    },
    now,
  });
  checkout.started('cs_1', 'https://pay.test/cs_1', now);
  return checkout;
}

function paid(amountTotal: number): ProviderCheckout {
  return {
    externalSessionId: 'cs_1',
    reference: 'chk_1',
    status: 'COMPLETE',
    paymentStatus: 'PAID',
    externalPaymentId: 'pi_1',
    externalSubscriptionId: null,
    amountTotal,
    amountTax: 0,
    currency: 'eur',
  };
}

describe('discounts (ADR-017)', () => {
  it('takes a rounded percentage, or a fixed amount never above the subtotal', () => {
    expect(discountAmountOf({ percentOff: 50, amountOff: null, currency: null }, 999)).toBe(500);
    expect(discountAmountOf({ percentOff: 15, amountOff: null, currency: null }, 2000)).toBe(300);
    expect(discountAmountOf({ percentOff: null, amountOff: 500, currency: 'EUR' }, 300)).toBe(300);
  });

  it("accepts the provider's rounding of a discount by one minor unit, and keeps what it charged", () => {
    const checkout = discounted(500);
    expect(checkout.converge(paid(500), now)).toBe(true);
    expect(checkout.toState()).toMatchObject({ status: 'PAID', amount: 500, discountAmount: 499 });
    expect(() => discounted(500).converge(paid(497), now)).toThrow(CheckoutMismatchError);
    // Without a discount, the amount is exact.
    expect(() => discounted(0).converge(paid(998), now)).toThrow(CheckoutMismatchError);
  });
});
