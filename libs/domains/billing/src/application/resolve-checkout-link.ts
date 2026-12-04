import type {
  DiscountState,
  PromotionCodeRefusal,
  PromotionCodeState,
} from '../domain/billing.types.js';
import { CheckoutLinkNotFoundError } from '../domain/errors.js';
import { discountAmountOf, promotionRefusal } from '../domain/promotion.js';
import type {
  CatalogOffer,
  CatalogOffers,
  CheckoutLinkRepository,
  Clock,
  DiscountRepository,
  ResolvedCheckoutLink,
} from './billing.types.js';

// The SaaS's app reads a link with its API key (ADR-017 § 4): what it sells, at what price with
// its code, and whether a checkout may start from it now. The token is not a secret; the read
// grants nothing.
export class ResolveCheckoutLink {
  constructor(
    private readonly deps: {
      links: CheckoutLinkRepository;
      discounts: DiscountRepository;
      offers: CatalogOffers;
      clock?: Clock;
    },
  ) {}

  async execute(token: string): Promise<ResolvedCheckoutLink> {
    const { links, offers } = this.deps;
    const link = await links.findByToken(token);
    if (!link) {
      throw new CheckoutLinkNotFoundError();
    }
    const now = this.deps.clock?.() ?? new Date();
    const { catalogPriceId, quantity, promotionCodeId } = link.toState();
    const offer = await offers.describe(catalogPriceId);
    const promotion = promotionCodeId === null ? null : await this.promotion(promotionCodeId);
    const subtotal = offer ? offer.amount * quantity : null;
    const promotionCodeRefusal =
      promotion && offer && subtotal !== null
        ? await this.refusal(promotion, offer, subtotal, now)
        : null;
    const discountAmount =
      promotion && subtotal !== null && promotionCodeRefusal === null
        ? discountAmountOf(promotion.discount, subtotal)
        : 0;
    const refusal =
      link.refusal(now) ??
      (!offer?.available ? 'NOT_SELLABLE' : null) ??
      (promotionCodeRefusal ? 'PROMOTION_CODE_INVALID' : null);
    return {
      link,
      offer,
      promotionCode: promotion?.code.code ?? null,
      discount: promotion?.discount ?? null,
      subtotal,
      discountAmount,
      total: subtotal === null ? null : subtotal - discountAmount,
      refusal,
      promotionCodeRefusal,
    };
  }

  private async promotion(
    codeId: string,
  ): Promise<{ code: PromotionCodeState; discount: DiscountState } | null> {
    const code = await this.deps.discounts.findCode(codeId);
    const discount = code ? await this.deps.discounts.find(code.discountId) : null;
    return code && discount ? { code: code.toState(), discount: discount.toState() } : null;
  }

  // Every rule of a checkout, limits included: pending checkouts hold their place.
  private async refusal(
    promotion: { code: PromotionCodeState; discount: DiscountState },
    offer: CatalogOffer,
    subtotal: number,
    now: Date,
  ): Promise<PromotionCodeRefusal | null> {
    const counts = await this.deps.discounts.redemptions([promotion.discount.id]);
    const used = (id: string) => {
      const count = counts.get(id);
      return count ? count.redeemed + count.reserved : 0;
    };
    return promotionRefusal({
      discount: promotion.discount,
      code: promotion.code,
      sale: {
        productId: offer.productId,
        currency: offer.currency,
        subtotal,
        mode: offer.type === 'recurring' ? 'subscription' : 'payment',
        // The price's trial: a ONCE code would not survive it (a former subscriber, who gets no
        // trial, is refused too).
        trial: offer.trialDays !== null,
      },
      usage: { discount: used(promotion.discount.id), code: used(promotion.code.id) },
      now,
    });
  }
}
