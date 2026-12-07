import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { type Database, uniqueViolationConstraint, withoutApplication } from '@pilo/database';
import type {
  CouponMappingState,
  DiscountRepository,
  RedemptionCounts,
} from '../application/billing.types.js';
import type { DiscountState } from '../domain/billing.types.js';
import { Discount } from '../domain/discount.js';
import { PromotionCode } from '../domain/promotion-code.js';
import { BILLING_CONSTRAINTS } from './billing.constants.js';
import {
  billingCouponMappings,
  billingDiscounts,
  billingPromotionCodes,
  billingRedemptions,
} from './billing.schema.js';

function toDiscount(row: typeof billingDiscounts.$inferSelect): Discount {
  return Discount.restore(withoutApplication(row) as DiscountState);
}

export class PostgresDiscountRepository implements DiscountRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<Discount[]> {
    const rows = await this.db
      .select()
      .from(billingDiscounts)
      .orderBy(desc(billingDiscounts.createdAt), desc(billingDiscounts.id));
    return rows.map(toDiscount);
  }

  async find(id: string): Promise<Discount | null> {
    const [row] = await this.db.select().from(billingDiscounts).where(eq(billingDiscounts.id, id));
    return row ? toDiscount(row) : null;
  }

  async insert(discount: Discount): Promise<void> {
    await this.db.insert(billingDiscounts).values(discount.toState());
  }

  async save(discount: Discount): Promise<void> {
    const { id, ...state } = discount.toState();
    await this.db.update(billingDiscounts).set(state).where(eq(billingDiscounts.id, id));
  }

  async codes(discountIds: string[]): Promise<PromotionCode[]> {
    if (discountIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select()
      .from(billingPromotionCodes)
      .where(inArray(billingPromotionCodes.discountId, discountIds))
      .orderBy(asc(billingPromotionCodes.createdAt), asc(billingPromotionCodes.id));
    return rows.map((row) => PromotionCode.restore(withoutApplication(row)));
  }

  async findCode(id: string): Promise<PromotionCode | null> {
    const [row] = await this.db
      .select()
      .from(billingPromotionCodes)
      .where(eq(billingPromotionCodes.id, id));
    return row ? PromotionCode.restore(withoutApplication(row)) : null;
  }

  async insertCode(code: PromotionCode): Promise<'saved' | 'code_taken'> {
    try {
      await this.db.insert(billingPromotionCodes).values(code.toState());
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === BILLING_CONSTRAINTS.uniquePromotionCode) {
        return 'code_taken';
      }
      throw error;
    }
  }

  async saveCode(code: PromotionCode): Promise<void> {
    const { id, ...state } = code.toState();
    await this.db.update(billingPromotionCodes).set(state).where(eq(billingPromotionCodes.id, id));
  }

  async findCodeByText(code: string): Promise<PromotionCode | null> {
    const [row] = await this.db
      .select()
      .from(billingPromotionCodes)
      .where(eq(billingPromotionCodes.codeKey, PromotionCode.keyOf(code)));
    return row ? PromotionCode.restore(withoutApplication(row)) : null;
  }

  async redemptions(discountIds: string[]): Promise<Map<string, RedemptionCounts>> {
    const counts = new Map<string, RedemptionCounts>();
    if (discountIds.length === 0) {
      return counts;
    }
    const rows = await this.db
      .select({
        discountId: billingRedemptions.discountId,
        promotionCodeId: billingRedemptions.promotionCodeId,
        status: billingRedemptions.status,
        count: sql<number>`count(*)::int`,
      })
      .from(billingRedemptions)
      .where(inArray(billingRedemptions.discountId, discountIds))
      .groupBy(
        billingRedemptions.discountId,
        billingRedemptions.promotionCodeId,
        billingRedemptions.status,
      );
    for (const row of rows) {
      for (const id of [row.discountId, row.promotionCodeId]) {
        const total = counts.get(id) ?? { redeemed: 0, reserved: 0 };
        if (row.status === 'REDEEMED') {
          total.redeemed += row.count;
        } else {
          total.reserved += row.count;
        }
        counts.set(id, total);
      }
    }
    return counts;
  }

  async coupon(discountId: string, providerConfigurationId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ externalCouponId: billingCouponMappings.externalCouponId })
      .from(billingCouponMappings)
      .where(
        and(
          eq(billingCouponMappings.discountId, discountId),
          eq(billingCouponMappings.providerConfigurationId, providerConfigurationId),
        ),
      );
    return row?.externalCouponId ?? null;
  }

  async insertCoupon(mapping: CouponMappingState): Promise<string> {
    await this.db.insert(billingCouponMappings).values(mapping).onConflictDoNothing();
    return (await this.coupon(mapping.discountId, mapping.providerConfigurationId))!;
  }
}
