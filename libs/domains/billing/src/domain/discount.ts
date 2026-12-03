import {
  CURRENCY_PATTERN,
  DISCOUNT_AMOUNT_MAX,
  DISCOUNT_NAME_MAX_LENGTH,
  DISCOUNT_PERCENT_RANGE,
  DISCOUNT_PRODUCTS_MAX,
  DISCOUNT_REPEATING_MONTHS_MAX,
  REDEMPTION_LIMIT_MAX,
} from './billing.constants.js';
import type {
  DiscountChanges,
  DiscountDuration,
  DiscountState,
  DiscountStatus,
  DiscountValue,
} from './billing.types.js';
import { BillingInvalidError, DiscountArchivedError } from './errors.js';

function isWholeBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function assertName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > DISCOUNT_NAME_MAX_LENGTH) {
    throw new BillingInvalidError(`name must be 1 to ${DISCOUNT_NAME_MAX_LENGTH} characters`);
  }
  return trimmed;
}

// Shared with promotion codes: a positive limit, an expiry in the future.
export function assertRedemptionLimit(limit: number | null): number | null {
  if (limit !== null && !isWholeBetween(limit, 1, REDEMPTION_LIMIT_MAX)) {
    throw new BillingInvalidError(`maxRedemptions must be between 1 and ${REDEMPTION_LIMIT_MAX}`);
  }
  return limit;
}

export function assertExpiry(expiresAt: Date | null, now: Date): Date | null {
  if (expiresAt !== null && expiresAt <= now) {
    throw new BillingInvalidError('expiresAt must be in the future');
  }
  return expiresAt;
}

function assertProducts(productIds: string[]): string[] {
  const unique = [...new Set(productIds)];
  if (unique.length > DISCOUNT_PRODUCTS_MAX) {
    throw new BillingInvalidError(`A discount names at most ${DISCOUNT_PRODUCTS_MAX} products`);
  }
  return unique;
}

function assertValue(input: {
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
}): DiscountValue {
  if (input.percentOff !== null && input.amountOff === null && input.currency === null) {
    if (!isWholeBetween(input.percentOff, DISCOUNT_PERCENT_RANGE.min, DISCOUNT_PERCENT_RANGE.max)) {
      throw new BillingInvalidError('percentOff must be a whole number from 1 to 100');
    }
    return { percentOff: input.percentOff, amountOff: null, currency: null };
  }
  if (input.percentOff === null && input.amountOff !== null && input.currency !== null) {
    if (!isWholeBetween(input.amountOff, 1, DISCOUNT_AMOUNT_MAX)) {
      throw new BillingInvalidError('amountOff must be a positive amount in minor units');
    }
    if (!CURRENCY_PATTERN.test(input.currency)) {
      throw new BillingInvalidError('currency must be an ISO 4217 code in upper case');
    }
    return { percentOff: null, amountOff: input.amountOff, currency: input.currency };
  }
  throw new BillingInvalidError('Give either percentOff, or amountOff with its currency');
}

function assertDuration(duration: DiscountDuration, months: number | null): number | null {
  if (duration !== 'REPEATING') {
    if (months !== null) {
      throw new BillingInvalidError('durationMonths is only for a REPEATING discount');
    }
    return null;
  }
  if (months === null || !isWholeBetween(months, 1, DISCOUNT_REPEATING_MONTHS_MAX)) {
    throw new BillingInvalidError(
      `A REPEATING discount lasts 1 to ${DISCOUNT_REPEATING_MONTHS_MAX} months`,
    );
  }
  return months;
}

// A reduction the admin offers (ADR-017 § 1): a percentage or a fixed amount, for one payment,
// N months or forever, optionally restricted to catalog products, limited and expiring. Its value
// and duration never change; an archived discount takes no new redemption and is never deleted.
export class Discount {
  private constructor(private state: DiscountState) {}

  static create(input: {
    id: string;
    name: string;
    percentOff: number | null;
    amountOff: number | null;
    currency: string | null;
    duration: DiscountDuration;
    durationMonths: number | null;
    productIds: string[];
    maxRedemptions: number | null;
    expiresAt: Date | null;
    now: Date;
  }): Discount {
    return new Discount({
      id: input.id,
      name: assertName(input.name),
      ...assertValue(input),
      duration: input.duration,
      durationMonths: assertDuration(input.duration, input.durationMonths),
      productIds: assertProducts(input.productIds),
      maxRedemptions: assertRedemptionLimit(input.maxRedemptions),
      expiresAt: assertExpiry(input.expiresAt, input.now),
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: DiscountState): Discount {
    return new Discount(structuredClone(state));
  }

  get id(): string {
    return this.state.id;
  }

  get status(): DiscountStatus {
    return this.state.archivedAt === null ? 'ACTIVE' : 'ARCHIVED';
  }

  get productIds(): string[] {
    return [...this.state.productIds];
  }

  assertActive(): void {
    if (this.status === 'ARCHIVED') {
      throw new DiscountArchivedError();
    }
  }

  update(changes: DiscountChanges, now: Date): void {
    this.assertActive();
    this.state = {
      ...this.state,
      ...(changes.name === undefined ? {} : { name: assertName(changes.name) }),
      ...(changes.productIds === undefined
        ? {}
        : { productIds: assertProducts(changes.productIds) }),
      ...(changes.maxRedemptions === undefined
        ? {}
        : { maxRedemptions: assertRedemptionLimit(changes.maxRedemptions) }),
      ...(changes.expiresAt === undefined
        ? {}
        : { expiresAt: assertExpiry(changes.expiresAt, now) }),
      updatedAt: now,
    };
  }

  // Archiving again changes nothing.
  archive(now: Date): void {
    if (this.state.archivedAt === null) {
      this.state = { ...this.state, archivedAt: now, updatedAt: now };
    }
  }

  toState(): DiscountState {
    return structuredClone(this.state);
  }
}
