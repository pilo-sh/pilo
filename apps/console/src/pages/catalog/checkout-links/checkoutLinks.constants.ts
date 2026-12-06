import type { StatusTone } from '@/components/patterns/patterns.types';
import type { CheckoutLinkForm, CheckoutLinkState } from './checkoutLinks.types';

// libs/domains/billing, checkout-links-admin.controller.ts (ADR-017 § 4).
export const CHECKOUT_LINKS_API = '/v1/admin/billing/checkout-links';
export const CHECKOUT_LINKS_KEY = ['billing', 'checkout-links'] as const;

// The API's limits.
export const CHECKOUT_LINK_NAME_MAX_LENGTH = 100;
export const CHECKOUT_LINK_QUANTITY_MAX = 100;
export const CHECKOUT_LINK_URL_MAX_LENGTH = 500;

export const CHECKOUT_LINK_FILTERS = ['ACTIVE', 'ARCHIVED', 'all'] as const;

export const CHECKOUT_LINK_TONES: Readonly<Record<CheckoutLinkState, StatusTone>> = {
  ACTIVE: 'success',
  ARCHIVED: 'neutral',
  EXPIRED: 'warning',
};

export const EMPTY_CHECKOUT_LINK_FORM: CheckoutLinkForm = {
  name: '',
  priceId: '',
  quantity: '1',
  promotionCodeId: '',
  successUrl: '',
  cancelUrl: '',
  expiresOn: '',
};
