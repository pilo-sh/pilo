import { PROMOTION_CODE_PATTERN } from './billing.constants.js';
import type { PromotionCodeChanges, PromotionCodeState } from './billing.types.js';
import { assertExpiry, assertRedemptionLimit } from './discount.js';
import { BillingInvalidError, PromotionCodeArchivedError } from './errors.js';

// What a buyer types at checkout (ADR-017 § 1): unique in the instance without case, pointing to
// one discount, with its own optional limit and expiry. Its text never changes.
export class PromotionCode {
  private constructor(private state: PromotionCodeState) {}

  static create(input: {
    id: string;
    discountId: string;
    code: string;
    maxRedemptions: number | null;
    expiresAt: Date | null;
    now: Date;
  }): PromotionCode {
    if (!PROMOTION_CODE_PATTERN.test(input.code)) {
      throw new BillingInvalidError('code must be 3 to 40 letters, digits, hyphens or underscores');
    }
    return new PromotionCode({
      id: input.id,
      discountId: input.discountId,
      code: input.code,
      codeKey: PromotionCode.keyOf(input.code),
      maxRedemptions: assertRedemptionLimit(input.maxRedemptions),
      expiresAt: assertExpiry(input.expiresAt, input.now),
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: PromotionCodeState): PromotionCode {
    return new PromotionCode({ ...state });
  }

  // How a typed code is compared.
  static keyOf(code: string): string {
    return code.trim().toUpperCase();
  }

  get id(): string {
    return this.state.id;
  }

  get discountId(): string {
    return this.state.discountId;
  }

  get isArchived(): boolean {
    return this.state.archivedAt !== null;
  }

  update(changes: PromotionCodeChanges, now: Date): void {
    if (this.isArchived) {
      throw new PromotionCodeArchivedError();
    }
    this.state = {
      ...this.state,
      ...(changes.maxRedemptions === undefined
        ? {}
        : { maxRedemptions: assertRedemptionLimit(changes.maxRedemptions) }),
      ...(changes.expiresAt === undefined
        ? {}
        : { expiresAt: assertExpiry(changes.expiresAt, now) }),
      updatedAt: now,
    };
  }

  archive(now: Date): void {
    if (this.state.archivedAt === null) {
      this.state = { ...this.state, archivedAt: now, updatedAt: now };
    }
  }

  toState(): PromotionCodeState {
    return { ...this.state };
  }
}
