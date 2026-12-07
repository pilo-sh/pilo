import type { StatusTone } from '@/components/patterns/patterns.types';
import type {
  DiscountDuration,
  DiscountFilter,
  DiscountForm,
  DiscountStatus,
  PromotionCodeForm,
} from './discounts.types';

// libs/domains/billing, discounts-admin.controller.ts (ADR-017).
export const DISCOUNTS_API = '/v1/admin/billing/discounts';
export const PROMOTION_CODES_API = '/v1/admin/billing/promotion-codes';

// The list's status tiles: the live discounts first (the list opens on them), every one last.
export const DISCOUNT_FILTERS: readonly DiscountFilter[] = ['ACTIVE', 'ARCHIVED', 'all'];

export const DISCOUNTS_KEY = ['billing', 'discounts'] as const;

// The API's limits (libs/domains/billing).
export const DISCOUNT_NAME_MAX_LENGTH = 100;
export const DISCOUNT_PERCENT_MIN = 1;
export const DISCOUNT_PERCENT_MAX = 100;
export const DISCOUNT_MONTHS_MAX = 120;
export const DISCOUNT_PRODUCTS_MAX = 100;
export const PROMOTION_CODE_PATTERN = /^[A-Za-z0-9_-]{3,40}$/;
export const PROMOTION_CODE_MAX_LENGTH = 40;

export const DISCOUNT_DURATIONS: readonly DiscountDuration[] = ['ONCE', 'REPEATING', 'FOREVER'];

export const DISCOUNT_STATUS_TONES: Readonly<Record<DiscountStatus, StatusTone>> = {
  ACTIVE: 'success',
  ARCHIVED: 'neutral',
};

// A suggested code: this many characters from an alphabet without look-alikes (0/O, 1/I/L).
export const GENERATED_CODE_LENGTH = 8;
export const GENERATED_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const EMPTY_DISCOUNT_FORM: DiscountForm = {
  name: '',
  kind: 'percent',
  percent: '',
  amount: '',
  currency: '',
  duration: 'ONCE',
  months: '3',
  allProducts: true,
  productIds: [],
  maxRedemptions: '',
  expiresOn: '',
};

export const EMPTY_CODE_FORM: PromotionCodeForm = { code: '', maxRedemptions: '', expiresOn: '' };

// A date field's value is a day; the discount or code ends at its last second, local time.
export const END_OF_DAY = 'T23:59:59';
