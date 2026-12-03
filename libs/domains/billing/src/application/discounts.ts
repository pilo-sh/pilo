import { generateId } from '@pilo/ids';
import { DISCOUNT_ID_PREFIX, PROMOTION_CODE_ID_PREFIX } from '../domain/billing.constants.js';
import type { DiscountChanges, PromotionCodeChanges } from '../domain/billing.types.js';
import { Discount } from '../domain/discount.js';
import {
  DiscountNotFoundError,
  DiscountProductNotFoundError,
  PromotionCodeNotFoundError,
  PromotionCodeTakenError,
} from '../domain/errors.js';
import { PromotionCode } from '../domain/promotion-code.js';
import type {
  CatalogProducts,
  Clock,
  CreateDiscountInput,
  CreatePromotionCodeInput,
  DiscountRepository,
  DiscountView,
  PromotionCodeView,
} from './billing.types.js';

// Admin: the instance's discounts and their promotion codes (ADR-017 § 1). Platform is their
// authority; the provider only applies them (a later step creates its coupons).
export class Discounts {
  constructor(
    private readonly discounts: DiscountRepository,
    private readonly products: CatalogProducts,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async list(): Promise<DiscountView[]> {
    const discounts = await this.discounts.list();
    const ids = discounts.map((discount) => discount.id);
    const [codes, redemptions] = await Promise.all([
      this.discounts.codes(ids),
      this.discounts.redemptions(ids),
    ]);
    return discounts.map((discount) => ({
      discount,
      codes: codes.filter((code) => code.discountId === discount.id),
      redemptions,
    }));
  }

  async get(id: string): Promise<DiscountView> {
    const discount = await this.load(id);
    const [codes, redemptions] = await Promise.all([
      this.discounts.codes([id]),
      this.discounts.redemptions([id]),
    ]);
    return { discount, codes, redemptions };
  }

  async create(input: CreateDiscountInput): Promise<DiscountView> {
    const productIds = input.productIds ?? [];
    await this.assertProducts(productIds);
    const discount = Discount.create({
      id: generateId(DISCOUNT_ID_PREFIX),
      name: input.name,
      percentOff: input.percentOff ?? null,
      amountOff: input.amountOff ?? null,
      currency: input.currency ?? null,
      duration: input.duration,
      durationMonths: input.durationMonths ?? null,
      productIds,
      maxRedemptions: input.maxRedemptions ?? null,
      expiresAt: input.expiresAt ?? null,
      now: this.clock(),
    });
    await this.discounts.insert(discount);
    return { discount, codes: [], redemptions: new Map() };
  }

  async update(id: string, changes: DiscountChanges): Promise<DiscountView> {
    const discount = await this.load(id);
    if (changes.productIds) {
      await this.assertProducts(changes.productIds);
    }
    discount.update(changes, this.clock());
    await this.discounts.save(discount);
    return this.get(id);
  }

  async archive(id: string): Promise<DiscountView> {
    const discount = await this.load(id);
    discount.archive(this.clock());
    await this.discounts.save(discount);
    return this.get(id);
  }

  async createCode(input: CreatePromotionCodeInput): Promise<PromotionCodeView> {
    const discount = await this.load(input.discountId);
    discount.assertActive();
    const code = PromotionCode.create({
      id: generateId(PROMOTION_CODE_ID_PREFIX),
      discountId: discount.id,
      code: input.code,
      maxRedemptions: input.maxRedemptions ?? null,
      expiresAt: input.expiresAt ?? null,
      now: this.clock(),
    });
    if ((await this.discounts.insertCode(code)) === 'code_taken') {
      throw new PromotionCodeTakenError();
    }
    return { code, redemptions: { redeemed: 0, reserved: 0 } };
  }

  async updateCode(id: string, changes: PromotionCodeChanges): Promise<PromotionCodeView> {
    const code = await this.loadCode(id);
    code.update(changes, this.clock());
    await this.discounts.saveCode(code);
    return this.codeView(code);
  }

  async archiveCode(id: string): Promise<PromotionCodeView> {
    const code = await this.loadCode(id);
    code.archive(this.clock());
    await this.discounts.saveCode(code);
    return this.codeView(code);
  }

  private async codeView(code: PromotionCode): Promise<PromotionCodeView> {
    const redemptions = await this.discounts.redemptions([code.discountId]);
    return { code, redemptions: redemptions.get(code.id) ?? { redeemed: 0, reserved: 0 } };
  }

  private async load(id: string): Promise<Discount> {
    const discount = await this.discounts.find(id);
    if (!discount) {
      throw new DiscountNotFoundError();
    }
    return discount;
  }

  private async loadCode(id: string): Promise<PromotionCode> {
    const code = await this.discounts.findCode(id);
    if (!code) {
      throw new PromotionCodeNotFoundError();
    }
    return code;
  }

  private async assertProducts(productIds: string[]): Promise<void> {
    if (productIds.length === 0) {
      return;
    }
    const existing = new Set(await this.products.existing(productIds));
    const missing = [...new Set(productIds)].filter((id) => !existing.has(id));
    if (missing.length > 0) {
      throw new DiscountProductNotFoundError(missing);
    }
  }
}
