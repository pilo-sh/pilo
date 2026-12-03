import { minorAmount } from '../catalog.forms';
import {
  DISCOUNT_MONTHS_MAX,
  DISCOUNT_NAME_MAX_LENGTH,
  DISCOUNT_PERCENT_MAX,
  DISCOUNT_PERCENT_MIN,
  END_OF_DAY,
  GENERATED_CODE_ALPHABET,
  GENERATED_CODE_LENGTH,
  PROMOTION_CODE_PATTERN,
} from './discounts.constants';
import type {
  Discount,
  DiscountEditInput,
  DiscountFilter,
  DiscountForm,
  DiscountInput,
  PromotionCode,
  PromotionCodeEditInput,
  PromotionCodeForm,
  PromotionCodeInput,
} from './discounts.types';

// A whole number typed in a field, or NaN; empty is undefined.
function wholeNumber(typed: string): number | undefined {
  const trimmed = typed.trim();
  if (!trimmed) return undefined;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

// A day typed in a date field, as the instant it ends in the admin's time zone; undefined when
// empty or not a day.
export function endOfDay(day: string): string | undefined {
  if (!day) return undefined;
  const at = new Date(`${day}${END_OF_DAY}`);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// An instant as the day a date field shows, in the admin's time zone.
export function dayOf(at: string | null): string {
  if (!at) return '';
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The fields the console refuses before sending, by the API's names.
export function discountProblems(form: DiscountForm, editing: boolean, now = new Date()): string[] {
  const problems: string[] = [];
  const name = form.name.trim();
  if (!name || name.length > DISCOUNT_NAME_MAX_LENGTH) problems.push('name');
  if (!editing) {
    if (form.kind === 'percent') {
      const percent = wholeNumber(form.percent);
      if (
        percent === undefined ||
        Number.isNaN(percent) ||
        percent < DISCOUNT_PERCENT_MIN ||
        percent > DISCOUNT_PERCENT_MAX
      ) {
        problems.push('percentOff');
      }
    } else {
      if (!form.currency) problems.push('currency');
      const amount = minorAmount(form.amount, form.currency || 'EUR');
      if (Number.isNaN(amount) || amount <= 0) problems.push('amountOff');
    }
    if (form.duration === 'REPEATING') {
      const months = wholeNumber(form.months);
      if (
        months === undefined ||
        Number.isNaN(months) ||
        months < 1 ||
        months > DISCOUNT_MONTHS_MAX
      ) {
        problems.push('durationMonths');
      }
    }
  }
  if (!form.allProducts && form.productIds.length === 0) problems.push('productIds');
  const max = wholeNumber(form.maxRedemptions);
  if (max !== undefined && (Number.isNaN(max) || max < 1)) problems.push('maxRedemptions');
  const expires = endOfDay(form.expiresOn);
  if (form.expiresOn && (!expires || new Date(expires) <= now)) problems.push('expiresAt');
  return problems;
}

export function discountInput(form: DiscountForm): DiscountInput {
  const max = wholeNumber(form.maxRedemptions);
  const expires = endOfDay(form.expiresOn);
  return {
    name: form.name.trim(),
    ...(form.kind === 'percent'
      ? { percentOff: Number(form.percent.trim()) }
      : { amountOff: minorAmount(form.amount, form.currency), currency: form.currency }),
    duration: form.duration,
    ...(form.duration === 'REPEATING' ? { durationMonths: Number(form.months.trim()) } : {}),
    productIds: form.allProducts ? [] : form.productIds,
    ...(max === undefined ? {} : { maxRedemptions: max }),
    ...(expires ? { expiresAt: expires } : {}),
  };
}

export function discountForm(discount: Discount): DiscountForm {
  return {
    name: discount.name,
    kind: discount.percentOff === null ? 'amount' : 'percent',
    percent: discount.percentOff === null ? '' : String(discount.percentOff),
    amount: '',
    currency: discount.currency ?? '',
    duration: discount.duration,
    months: String(discount.durationMonths ?? ''),
    allProducts: discount.productIds.length === 0,
    productIds: discount.productIds,
    maxRedemptions: discount.maxRedemptions === null ? '' : String(discount.maxRedemptions),
    expiresOn: dayOf(discount.expiresAt),
  };
}

// Only what changed is sent; a limit or a day cleared is sent as null.
export function discountChanges(discount: Discount, form: DiscountForm): DiscountEditInput {
  const input: DiscountEditInput = {};
  const name = form.name.trim();
  if (name !== discount.name) input.name = name;
  const products = form.allProducts ? [] : form.productIds;
  if (products.toSorted().join() !== discount.productIds.toSorted().join()) {
    input.productIds = products;
  }
  const max = wholeNumber(form.maxRedemptions) ?? null;
  if (max !== discount.maxRedemptions) input.maxRedemptions = max;
  if (form.expiresOn !== dayOf(discount.expiresAt)) {
    input.expiresAt = endOfDay(form.expiresOn) ?? null;
  }
  return input;
}

export function codeProblems(
  form: PromotionCodeForm,
  editing: boolean,
  now = new Date(),
): string[] {
  const problems: string[] = [];
  if (!editing && !PROMOTION_CODE_PATTERN.test(form.code.trim())) problems.push('code');
  const max = wholeNumber(form.maxRedemptions);
  if (max !== undefined && (Number.isNaN(max) || max < 1)) problems.push('maxRedemptions');
  const expires = endOfDay(form.expiresOn);
  if (form.expiresOn && (!expires || new Date(expires) <= now)) problems.push('expiresAt');
  return problems;
}

export function codeInput(form: PromotionCodeForm): PromotionCodeInput {
  const max = wholeNumber(form.maxRedemptions);
  const expires = endOfDay(form.expiresOn);
  return {
    code: form.code.trim(),
    ...(max === undefined ? {} : { maxRedemptions: max }),
    ...(expires ? { expiresAt: expires } : {}),
  };
}

export function codeForm(code: PromotionCode): PromotionCodeForm {
  return {
    code: code.code,
    maxRedemptions: code.maxRedemptions === null ? '' : String(code.maxRedemptions),
    expiresOn: dayOf(code.expiresAt),
  };
}

export function codeChanges(code: PromotionCode, form: PromotionCodeForm): PromotionCodeEditInput {
  const input: PromotionCodeEditInput = {};
  const max = wholeNumber(form.maxRedemptions) ?? null;
  if (max !== code.maxRedemptions) input.maxRedemptions = max;
  if (form.expiresOn !== dayOf(code.expiresAt)) {
    input.expiresAt = endOfDay(form.expiresOn) ?? null;
  }
  return input;
}

// A code to suggest: letters and digits a buyer cannot mistake for one another.
export function generateCode(random: () => number = Math.random): string {
  return Array.from(
    { length: GENERATED_CODE_LENGTH },
    () => GENERATED_CODE_ALPHABET[Math.floor(random() * GENERATED_CODE_ALPHABET.length)],
  ).join('');
}

// Whether an expiry has passed: the discount or code is still ACTIVE but no checkout takes it.
export function isExpired(at: string | null, now = new Date()): boolean {
  return at !== null && new Date(at) <= now;
}

export function filterDiscounts(
  discounts: readonly Discount[],
  filter: DiscountFilter,
): Discount[] {
  return filter === 'all' ? [...discounts] : discounts.filter((one) => one.status === filter);
}

export function activeCodeCount(discount: Discount): number {
  return discount.codes.filter((code) => code.status === 'ACTIVE').length;
}
