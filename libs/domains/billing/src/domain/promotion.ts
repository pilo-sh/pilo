import type {
  DiscountState,
  DiscountValue,
  PromotionCodeRefusal,
  PromotionCodeState,
  PromotionSale,
  RedemptionUsage,
} from './billing.types.js';

function expired(expiresAt: Date | null, now: Date): boolean {
  return expiresAt !== null && expiresAt <= now;
}

function full(limit: number | null, used: number): boolean {
  return limit !== null && used >= limit;
}

// What the discount takes off a subtotal: a percentage rounded to the minor unit, or a fixed
// amount never above the subtotal.
export function discountAmountOf(value: DiscountValue, subtotal: number): number {
  if (value.percentOff !== null) {
    return Math.round((subtotal * value.percentOff) / 100);
  }
  return Math.min(value.amountOff, subtotal);
}

// Why a promotion code may not apply to this sale now, or null when it may (ADR-017 § 1). The
// usage is checked under the discount's lock, once the rest passed: without it, only the rules
// that need no count are checked.
export function promotionRefusal(input: {
  discount: DiscountState;
  code: PromotionCodeState;
  sale: PromotionSale;
  usage: RedemptionUsage | null;
  now: Date;
}): PromotionCodeRefusal | null {
  const { discount, code, sale, usage, now } = input;
  if (discount.archivedAt !== null || code.archivedAt !== null) {
    return 'ARCHIVED';
  }
  if (expired(discount.expiresAt, now) || expired(code.expiresAt, now)) {
    return 'EXPIRED';
  }
  if (discount.productIds.length > 0 && !discount.productIds.includes(sale.productId)) {
    return 'PRODUCT_NOT_ELIGIBLE';
  }
  if (discount.currency !== null && discount.currency !== sale.currency) {
    return 'CURRENCY_MISMATCH';
  }
  // The provider takes no free one-time payment; a subscription may start free.
  if (sale.mode === 'payment' && discountAmountOf(discount, sale.subtotal) >= sale.subtotal) {
    return 'ZERO_AMOUNT';
  }
  if (sale.trial && discount.duration === 'ONCE') {
    return 'TRIAL_CONFLICT';
  }
  if (
    usage !== null &&
    (full(discount.maxRedemptions, usage.discount) || full(code.maxRedemptions, usage.code))
  ) {
    return 'LIMIT_REACHED';
  }
  return null;
}
