import { isBillingUrl } from '@/pages/settings/payments/payments.helpers';
import { dayOf, endOfDay, isExpired } from '../discounts/discounts.rules';
import {
  CHECKOUT_LINK_NAME_MAX_LENGTH,
  CHECKOUT_LINK_QUANTITY_MAX,
} from './checkoutLinks.constants';
import type {
  CheckoutLink,
  CheckoutLinkEditInput,
  CheckoutLinkFilter,
  CheckoutLinkForm,
  CheckoutLinkInput,
  CheckoutLinkState,
} from './checkoutLinks.types';

// The active links first, then by name; a filter keeps one status, or all.
export function filterLinks(links: readonly CheckoutLink[], filter: CheckoutLinkFilter) {
  return links
    .filter((one) => filter === 'all' || one.status === filter)
    .toSorted(
      (a, b) =>
        (a.status === 'ACTIVE' ? 0 : 1) - (b.status === 'ACTIVE' ? 0 : 1) ||
        a.name.localeCompare(b.name),
    );
}

// Active, archived, or active but past its expiry.
export function linkState(link: CheckoutLink, now = new Date()): CheckoutLinkState {
  if (link.status === 'ARCHIVED') return 'ARCHIVED';
  return isExpired(link.expiresAt, now) ? 'EXPIRED' : 'ACTIVE';
}

function quantityOf(value: string): number | undefined {
  const number = Number(value.trim());
  return Number.isInteger(number) && number >= 1 && number <= CHECKOUT_LINK_QUANTITY_MAX
    ? number
    : undefined;
}

// The fields the console refuses before sending, by the API's names.
export function linkProblems(form: CheckoutLinkForm, editing: boolean, now = new Date()): string[] {
  const problems: string[] = [];
  const name = form.name.trim();
  if (!name || name.length > CHECKOUT_LINK_NAME_MAX_LENGTH) problems.push('name');
  if (!editing && !form.priceId) problems.push('priceId');
  if (quantityOf(form.quantity) === undefined) problems.push('quantity');
  if (form.successUrl.trim() && !isBillingUrl(form.successUrl.trim()))
    problems.push('successUrlTemplate');
  if (form.cancelUrl.trim() && !isBillingUrl(form.cancelUrl.trim()))
    problems.push('cancelUrlTemplate');
  const expires = endOfDay(form.expiresOn);
  if (form.expiresOn && (!expires || new Date(expires) <= now)) problems.push('expiresAt');
  return problems;
}

export function linkInput(form: CheckoutLinkForm): CheckoutLinkInput {
  const input: CheckoutLinkInput = {
    name: form.name.trim(),
    priceId: form.priceId,
    quantity: quantityOf(form.quantity) ?? 1,
  };
  if (form.promotionCodeId) input.promotionCodeId = form.promotionCodeId;
  if (form.successUrl.trim()) input.successUrlTemplate = form.successUrl.trim();
  if (form.cancelUrl.trim()) input.cancelUrlTemplate = form.cancelUrl.trim();
  const expires = endOfDay(form.expiresOn);
  if (expires) input.expiresAt = expires;
  return input;
}

export function linkForm(link: CheckoutLink): CheckoutLinkForm {
  return {
    name: link.name,
    priceId: link.priceId,
    quantity: String(link.quantity),
    promotionCodeId: link.promotionCodeId ?? '',
    successUrl: link.successUrlTemplate ?? '',
    cancelUrl: link.cancelUrlTemplate ?? '',
    expiresOn: dayOf(link.expiresAt),
  };
}

// What changed since the link was read; an emptied field is cleared.
export function linkChanges(link: CheckoutLink, form: CheckoutLinkForm): CheckoutLinkEditInput {
  const input: CheckoutLinkEditInput = {};
  const name = form.name.trim();
  if (name !== link.name) input.name = name;
  const quantity = quantityOf(form.quantity);
  if (quantity !== undefined && quantity !== link.quantity) input.quantity = quantity;
  if (form.promotionCodeId !== (link.promotionCodeId ?? ''))
    input.promotionCodeId = form.promotionCodeId || null;
  if (form.successUrl.trim() !== (link.successUrlTemplate ?? ''))
    input.successUrlTemplate = form.successUrl.trim() || null;
  if (form.cancelUrl.trim() !== (link.cancelUrlTemplate ?? ''))
    input.cancelUrlTemplate = form.cancelUrl.trim() || null;
  if (form.expiresOn !== dayOf(link.expiresAt)) input.expiresAt = endOfDay(form.expiresOn) ?? null;
  return input;
}
