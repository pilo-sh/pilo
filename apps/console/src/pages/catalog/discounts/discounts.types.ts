// A discount as /v1/admin/billing/discounts answers it (libs/domains/billing, ADR-017): a value
// (a percentage, or an amount in a currency's minor unit), how long it applies, the catalog
// products it is for (none: every product), and its promotion codes. Its value and duration
// never change; it is archived, never deleted.
export interface Discount {
  id: string;
  name: string;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  duration: DiscountDuration;
  durationMonths: number | null;
  productIds: string[];
  maxRedemptions: number | null;
  expiresAt: string | null;
  status: DiscountStatus;
  archivedAt: string | null;
  // All its codes together.
  redemptions: Redemptions;
  createdAt: string;
  updatedAt: string;
  codes: PromotionCode[];
}

// Paid checkouts that used it, and pending ones holding a place; a limit counts both.
export interface Redemptions {
  redeemed: number;
  reserved: number;
}

// ONCE: the first payment; REPEATING: durationMonths months; FOREVER: as long as the subscription.
export type DiscountDuration = 'ONCE' | 'REPEATING' | 'FOREVER';

export type DiscountStatus = 'ACTIVE' | 'ARCHIVED';

// The list's filter: the active discounts, the archived ones, or all.
export type DiscountFilter = DiscountStatus | 'all';

// What a buyer types at checkout: unique in the instance whatever its case, with its own limit
// and expiry. Its text never changes.
export interface PromotionCode {
  id: string;
  discountId: string;
  code: string;
  maxRedemptions: number | null;
  expiresAt: string | null;
  status: DiscountStatus;
  archivedAt: string | null;
  redemptions: Redemptions;
  createdAt: string;
  updatedAt: string;
}

// A percentage off, or an amount off in one currency.
export type DiscountKind = 'percent' | 'amount';

export interface DiscountInput {
  name: string;
  percentOff?: number;
  amountOff?: number;
  currency?: string;
  duration: DiscountDuration;
  durationMonths?: number;
  productIds: string[];
  maxRedemptions?: number;
  expiresAt?: string;
}

export interface DiscountEditInput {
  name?: string;
  productIds?: string[];
  maxRedemptions?: number | null;
  expiresAt?: string | null;
}

export interface PromotionCodeInput {
  code: string;
  maxRedemptions?: number;
  expiresAt?: string;
}

export interface PromotionCodeEditInput {
  maxRedemptions?: number | null;
  expiresAt?: string | null;
}

// The discount sheet's fields, as typed. Products: none ticked means every product.
export interface DiscountForm {
  name: string;
  kind: DiscountKind;
  percent: string;
  amount: string;
  currency: string;
  duration: DiscountDuration;
  months: string;
  allProducts: boolean;
  productIds: string[];
  maxRedemptions: string;
  // A day (YYYY-MM-DD): the discount ends at the end of it, in the admin's time zone.
  expiresOn: string;
}

export interface PromotionCodeForm {
  code: string;
  maxRedemptions: string;
  expiresOn: string;
}

// The routes over a discount's page: its edit sheet, or a code's sheet (new or edit).
export type DiscountSheet = 'edit' | 'newCode' | 'editCode';
