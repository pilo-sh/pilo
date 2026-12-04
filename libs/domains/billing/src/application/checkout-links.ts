import { generateId } from '@pilo/ids';
import {
  CHECKOUT_LINK_ID_PREFIX,
  CHECKOUT_LINK_TOKEN_PLACEHOLDER,
} from '../domain/billing.constants.js';
import type { CheckoutLinkChanges } from '../domain/billing.types.js';
import { CheckoutLink } from '../domain/checkout-link.js';
import {
  CatalogPriceNotFoundError,
  CheckoutLinkNotFoundError,
  PromotionCodeInvalidError,
  PromotionCodeNotFoundError,
} from '../domain/errors.js';
import { promotionRefusal } from '../domain/promotion.js';
import type {
  BillingSettingsRepository,
  CatalogOffers,
  CheckoutLinkRepository,
  CheckoutLinkView,
  Clock,
  CreateCheckoutLinkInput,
  DiscountRepository,
} from './billing.types.js';

// Admin: links to buy one catalog price, optionally with a promotion code applied in advance
// (ADR-017 § 4). A link's code must suit its price; its limits are checked at each checkout.
export class CheckoutLinks {
  constructor(
    private readonly deps: {
      links: CheckoutLinkRepository;
      discounts: DiscountRepository;
      offers: CatalogOffers;
      settings: BillingSettingsRepository;
      clock?: Clock;
    },
  ) {}

  async list(): Promise<CheckoutLinkView[]> {
    return this.views(await this.deps.links.list());
  }

  async get(id: string): Promise<CheckoutLinkView> {
    const [view] = await this.views([await this.load(id)]);
    return view!;
  }

  async create(input: CreateCheckoutLinkInput): Promise<CheckoutLinkView> {
    const now = this.now();
    const link = CheckoutLink.create({
      id: generateId(CHECKOUT_LINK_ID_PREFIX),
      name: input.name,
      catalogPriceId: input.priceId,
      quantity: input.quantity ?? 1,
      promotionCodeId: input.promotionCodeId ?? null,
      successUrlTemplate: input.successUrlTemplate ?? null,
      cancelUrlTemplate: input.cancelUrlTemplate ?? null,
      expiresAt: input.expiresAt ?? null,
      now,
    });
    await this.assertSellable(link, now);
    await this.deps.links.insert(link);
    return this.get(link.id);
  }

  async update(id: string, changes: CheckoutLinkChanges): Promise<CheckoutLinkView> {
    const now = this.now();
    const link = await this.load(id);
    link.update(changes, now);
    if (changes.quantity !== undefined || changes.promotionCodeId !== undefined) {
      await this.assertSellable(link, now);
    }
    await this.deps.links.save(link);
    return this.get(id);
  }

  async archive(id: string): Promise<CheckoutLinkView> {
    const link = await this.load(id);
    link.archive(this.now());
    await this.deps.links.save(link);
    return this.get(id);
  }

  // The price exists, and the code, if any, suits it: its limits are left to each checkout.
  private async assertSellable(link: CheckoutLink, now: Date): Promise<void> {
    const { catalogPriceId, quantity, promotionCodeId } = link.toState();
    const offer = await this.deps.offers.describe(catalogPriceId);
    if (!offer) {
      throw new CatalogPriceNotFoundError();
    }
    if (promotionCodeId === null) {
      return;
    }
    const code = await this.deps.discounts.findCode(promotionCodeId);
    const discount = code ? await this.deps.discounts.find(code.discountId) : null;
    if (!code || !discount) {
      throw new PromotionCodeNotFoundError();
    }
    const refusal = promotionRefusal({
      discount: discount.toState(),
      code: code.toState(),
      sale: {
        productId: offer.productId,
        currency: offer.currency,
        subtotal: offer.amount * quantity,
        mode: offer.type === 'recurring' ? 'subscription' : 'payment',
        // The price's trial: a ONCE code would not survive it (a former subscriber, who gets no
        // trial, is refused too).
        trial: offer.trialDays !== null,
      },
      usage: null,
      now,
    });
    if (refusal) {
      throw new PromotionCodeInvalidError(refusal);
    }
  }

  private async views(links: CheckoutLink[]): Promise<CheckoutLinkView[]> {
    const { checkoutLinkUrlTemplate } = (await this.deps.settings.get()).toState();
    const codeIds = [...new Set(links.flatMap((link) => link.toState().promotionCodeId ?? []))];
    const codes = new Map(
      await Promise.all(
        codeIds.map(
          async (id) =>
            [id, (await this.deps.discounts.findCode(id))?.toState().code ?? null] as const,
        ),
      ),
    );
    return links.map((link) => {
      const { token, promotionCodeId } = link.toState();
      return {
        link,
        promotionCode: promotionCodeId === null ? null : (codes.get(promotionCodeId) ?? null),
        url: checkoutLinkUrlTemplate?.replaceAll(CHECKOUT_LINK_TOKEN_PLACEHOLDER, token) ?? null,
      };
    });
  }

  private async load(id: string): Promise<CheckoutLink> {
    const link = await this.deps.links.find(id);
    if (!link) {
      throw new CheckoutLinkNotFoundError();
    }
    return link;
  }

  private now(): Date {
    return this.deps.clock?.() ?? new Date();
  }
}
