// A checkout link (ADR-017 § 4, GET /v1/admin/billing/checkout-links): a record, not a page. It
// sells one catalog price, which never changes, with a default quantity and optionally a promotion
// code applied in advance, its own return addresses and an expiry. `url` is the link in the SaaS's
// app when the billing settings say where links point; null otherwise, and only the token shows.
export interface CheckoutLink {
  id: string;
  token: string;
  url: string | null;
  name: string;
  priceId: string;
  quantity: number;
  promotionCodeId: string | null;
  promotionCode: string | null;
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  expiresAt: string | null;
  status: CheckoutLinkStatus;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CheckoutLinkStatus = 'ACTIVE' | 'ARCHIVED';

// What a link's badge says: active, archived, or active but past its expiry.
export type CheckoutLinkState = CheckoutLinkStatus | 'EXPIRED';

// The list's filter: the active links, the archived ones, or all.
export type CheckoutLinkFilter = CheckoutLinkStatus | 'all';

export interface CheckoutLinkInput {
  name: string;
  priceId: string;
  quantity: number;
  promotionCodeId?: string;
  successUrlTemplate?: string;
  cancelUrlTemplate?: string;
  expiresAt?: string;
}

// PATCH: what changed only; null clears an optional field. The price never changes.
export interface CheckoutLinkEditInput {
  name?: string;
  quantity?: number;
  promotionCodeId?: string | null;
  successUrlTemplate?: string | null;
  cancelUrlTemplate?: string | null;
  expiresAt?: string | null;
}

// The sheet's fields, as typed. A day (YYYY-MM-DD) for the expiry: the link ends at its end.
export interface CheckoutLinkForm {
  name: string;
  priceId: string;
  quantity: string;
  promotionCodeId: string;
  successUrl: string;
  cancelUrl: string;
  expiresOn: string;
}

// A price a link can sell, named for the picker: its product, then its amount and cadence, and
// its market when it has one.
export interface PriceChoice {
  id: string;
  product: string;
  label: string;
}

// An active promotion code, with the discount it gives.
export interface CodeChoice {
  id: string;
  code: string;
  discount: string;
}
