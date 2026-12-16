import type { WebhookEventKind } from '../../domain/billing.types.js';

// Stripe events and what they mean for Pilo (kinds): the only place their names appear.
export const STRIPE_EVENT_KINDS: Record<string, WebhookEventKind> = {
  'checkout.session.completed': 'CHECKOUT_UPDATED',
  'checkout.session.async_payment_succeeded': 'CHECKOUT_UPDATED',
  'checkout.session.expired': 'CHECKOUT_UPDATED',
  'checkout.session.async_payment_failed': 'CHECKOUT_PAYMENT_FAILED',
  // Renewals paid or failed, cancellations and ends: all re-read the subscription.
  'customer.subscription.updated': 'SUBSCRIPTION_UPDATED',
  'customer.subscription.deleted': 'SUBSCRIPTION_UPDATED',
  'invoice.paid': 'SUBSCRIPTION_UPDATED',
  'invoice.payment_failed': 'SUBSCRIPTION_UPDATED',
};
// Events about an invoice are handled as events about its subscription.
export const STRIPE_INVOICE_EVENTS = ['invoice.paid', 'invoice.payment_failed'];
// A failed renewal Stripe still retries (grace decides the end); an ended subscription.
export const STRIPE_PAST_DUE_STATUSES = ['past_due', 'unpaid', 'paused'];
export const STRIPE_ENDED_STATUSES = ['canceled', 'incomplete_expired'];
// The customer portal configuration this adapter creates and reuses in the SaaS's Stripe
// account, recognised by this metadata (one per cancellation mode). Never the account's
// default one.
export const STRIPE_PORTAL_METADATA_KEY = 'platform_portal';
export const STRIPE_PORTAL_VERSION = 'v1';
export const STRIPE_PORTAL_NAME = 'Platform customer portal';
export const STRIPE_PORTAL_CUSTOMER_UPDATES = [
  'email',
  'address',
  'name',
  'phone',
  'tax_id',
] as const;

// The API version the adapter was written against, pinned so that an account upgrade never
// changes what the adapter reads.
export const STRIPE_API_VERSION = '2026-09-30.endive';
export const STRIPE_SIGNATURE_HEADER = 'stripe-signature';
// A slow or silent Stripe is an unavailable one; the SDK retries idempotent calls itself.
export const STRIPE_TIMEOUT_MS = 15_000;
export const STRIPE_MAX_NETWORK_RETRIES = 2;

// The mode of a key, from its prefix: secret (`sk_`) or restricted (`rk_`) keys only.
export const STRIPE_LIVE_KEY_PREFIXES = ['sk_live_', 'rk_live_'] as const;
export const STRIPE_TEST_KEY_PREFIXES = ['sk_test_', 'rk_test_'] as const;

// The permissions a restricted key needs, named as Stripe's dashboard groups them (ADR-016).
// Reading each resource is probed when the key is connected; a write the key lacks surfaces at
// its first use as the provider's `StripePermissionError`.
export const STRIPE_PERMISSIONS = {
  account: 'account',
  customers: 'customers',
  prices: 'prices',
  checkoutSessions: 'checkout_sessions',
  subscriptions: 'subscriptions',
  subscriptionSchedules: 'subscription_schedules',
  customerPortal: 'customer_portal',
  coupons: 'coupons',
  // Read only: a subscription is read with its latest invoice (#466).
  invoices: 'invoices',
  webhookEndpoints: 'webhook_endpoints',
  // Used only by what needs them (#437), so never probed when the key is connected: writing
  // products and prices to publish the catalog, reading the tax settings before `provider_tax`.
  products: 'products',
  taxSettings: 'tax_settings',
} as const;

// The coupons this adapter creates for Pilo's discounts (ADR-017 § 2): one per discount in
// an account, with an id derived from the discount's and recognised by this metadata. Stripe
// limits a coupon's name to 40 characters.
export const STRIPE_COUPON_ID_PREFIX = 'platform_';
export const STRIPE_COUPON_METADATA_KEY = 'platform_discount';
export const STRIPE_COUPON_NAME_MAX_LENGTH = 40;
export const STRIPE_RESOURCE_EXISTS = 'resource_already_exists';
export const STRIPE_COUPON_DURATIONS = {
  ONCE: 'once',
  REPEATING: 'repeating',
  FOREVER: 'forever',
} as const;

// Recognises the endpoints this adapter creates; it never changes one it did not create.
export const STRIPE_WEBHOOK_METADATA_KEY = 'platform_configuration';
export const STRIPE_WEBHOOK_DESCRIPTION = 'Platform';

// The products and prices this adapter creates for catalog products and prices (#437). A product
// takes an id derived from the catalog product's, so that creating it twice finds it again; a
// price cannot choose its id, and is found again among its product's prices by this metadata.
// An object under these ids or keys that does not carry them is not Pilo's: never used.
export const STRIPE_PRODUCT_ID_PREFIX = 'pilo_';
export const STRIPE_PRODUCT_METADATA_KEY = 'pilo_product';
export const STRIPE_PRICE_METADATA_KEY = 'pilo_price';
// How many prices of one product are read to find one again.
export const STRIPE_PRICE_SCAN_LIMIT = 1000;
// Stripe bills at most every three years (docs.stripe.com/api/prices/create, recurring).
export const STRIPE_MAX_INTERVAL_COUNT = { month: 36, year: 3 } as const;
// The request parameters of a price Stripe may refuse, as the catalog names them.
export const STRIPE_PRICE_PARAM_FIELDS: Record<string, string> = {
  unit_amount: 'amount',
  currency: 'currency',
  'recurring[interval]': 'interval',
  'recurring[interval_count]': 'intervalCount',
};
export const STRIPE_TAX_CODE_PARAM = 'tax_code';

// Reading what the account already sells, to import it (#437; docs.stripe.com/api/products/list,
// /api/prices/list and /api/prices/object, read on 2026-12-10). Lists take `limit` from 1 to
// 100 and `starting_after`, an object id. A price's `currency_options` is only returned when
// asked for with `expand`; its `tiers` are not needed, `billing_scheme` says enough.
export const STRIPE_PRICE_PAGE_SIZE = 100;
export const STRIPE_LISTED_PRICE_EXPAND = ['data.currency_options'];
export const STRIPE_IMPORTED_PRICE_EXPAND = ['product', 'currency_options'];
export const STRIPE_CURSOR_PARAM = 'starting_after';
export const STRIPE_METERED_USAGE = 'metered';
export const STRIPE_TIERED_SCHEME = 'tiered';
export const STRIPE_TAX_CODE_PATTERN = /^txcd_\d{8}$/;

// Stripe Tax (`provider_tax`): the Checkout Session computes tax from the buyer's billing
// address, collected in full and saved on the customer Pilo passes, and offers a business
// tax id, whose business name is saved on the customer (docs.stripe.com/tax/checkout/page and
// /tax/checkout/tax-ids, "Existing customers").
export const STRIPE_TAX_CHECKOUT_PARAMS = {
  automatic_tax: { enabled: true },
  tax_id_collection: { enabled: true },
  billing_address_collection: 'required',
  customer_update: { address: 'auto', name: 'auto' },
} as const;

// Stripe Managed Payments (`merchant_of_record`): one parameter turns it on, and Stripe then
// controls tax, payment methods, addresses and what follows the sale.
export const STRIPE_MANAGED_PAYMENTS_CHECKOUT_PARAMS = {
  managed_payments: { enabled: true },
} as const;
// What a Managed Payments session must not carry, per mode
// (docs.stripe.com/payments/managed-payments/update-checkout, "Remove unsupported
// parameters", read on 2026-12-10). Dotted paths: `a.b` is `a[b]` in the request.
export const STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS = {
  subscription: [
    'adaptive_pricing',
    'automatic_tax',
    'tax_id_collection',
    'subscription_data.default_tax_rates',
    'payment_method_configuration',
    'payment_method_types',
    'customer_update.name',
    'customer_update.address',
    'shipping_address_collection',
    'shipping_options',
    'subscription_data.application_fee_percent',
    'subscription_data.on_behalf_of',
    'subscription_data.transfer_data',
    'custom_text.submit.message',
    'subscription_data.invoice_settings',
    'invoice_creation',
  ],
  payment: [
    'automatic_tax',
    'tax_id_collection',
    'excluded_payment_method_types',
    'adaptive_pricing',
    'payment_method_configuration',
    'payment_method_types',
    'customer_update.name',
    'customer_update.address',
    'shipping_address_collection',
    'shipping_options',
    'payment_intent_data.shipping',
    'payment_intent_data.application_fee_amount',
    'payment_intent_data.on_behalf_of',
    'payment_intent_data.transfer_data',
    'payment_intent_data.transfer_group',
    'custom_text.submit.message',
    'invoice_creation',
    'payment_intent_data.statement_descriptor',
    'payment_intent_data.statement_descriptor_suffix',
    'payment_intent_data.receipt_email',
  ],
} as const;

// The product tax codes eligible for Managed Payments
// (docs.stripe.com/payments/managed-payments/eligibility, "Eligible tax codes", read on
// 2026-12-10): digital products only. Stripe Tax accepts every code Stripe publishes; only
// these may be sold with Stripe as merchant of record.
export const STRIPE_MANAGED_PAYMENTS_TAX_CODES: readonly (readonly [string, string])[] = [
  ['txcd_10000000', 'General - Electronically Supplied Services'],
  ['txcd_10010001', 'Infrastructure as a service (IaaS) - personal use'],
  ['txcd_10101000', 'Infrastructure as a service (IaaS) - business use'],
  ['txcd_10102000', 'Platform as a service (PaaS) - business use'],
  ['txcd_10102001', 'Platform as a Service (PaaS) - personal use'],
  ['txcd_10103000', 'Software as a service (SaaS) - personal use'],
  ['txcd_10103001', 'Software as a service (SaaS) - business use'],
  ['txcd_10103100', 'Software as a service (SaaS) - electronic download - personal use'],
  ['txcd_10103101', 'Software as a service (SaaS) - electronic download - business use'],
  ['txcd_10105001', 'Artificial Intelligence as a Service (AIaaS) - Cloud Based - Personal Use'],
  ['txcd_10105002', 'Artificial Intelligence as a Service (AIaaS) - Cloud Based - Business Use'],
  [
    'txcd_10105003',
    'Artificial Intelligence as a Service (AIaaS) - Cloud Based & Downloaded - Personal Use',
  ],
  [
    'txcd_10105004',
    'Artificial Intelligence as a Service (AIaaS) - Cloud Based & Downloaded - Business Use',
  ],
  ['txcd_10201000', 'Video Games - downloaded - non subscription - with permanent rights'],
  ['txcd_10201001', 'Video Games - downloaded - non subscription - with limited rights'],
  ['txcd_10201002', 'Video Games - downloaded - subscription - with conditional rights'],
  ['txcd_10201003', 'Video Games - streamed - non subscription - with limited rights'],
  ['txcd_10201004', 'Video Games - streamed - subscription - with conditional rights'],
  ['txcd_10202000', 'Downloadable Software - personal use'],
  ['txcd_10202001', 'Downloadable Software - non-recreational - personal use'],
  ['txcd_10202003', 'Downloadable Software - business use'],
  ['txcd_10301000', 'Audiobook'],
  ['txcd_10302000', 'Digital Books - downloaded - non subscription - with permanent rights'],
  ['txcd_10302001', 'Digital Books - downloaded - non subscription - with limited rights'],
  ['txcd_10302002', 'Digital Books - downloaded - subscription - with conditional rights'],
  ['txcd_10302003', 'Digital Books - viewable only - subscription - with conditional rights'],
  [
    'txcd_10303000',
    'Digital Magazines/Periodicals - downloadable - subscription - with conditional rights',
  ],
  [
    'txcd_10303002',
    'Digital Magazines/Periodicals - viewable only - subscription - with conditional rights',
  ],
  [
    'txcd_10303100',
    'Digital Magazines/Periodicals - downloadable - non subscription - with permanent rights',
  ],
  [
    'txcd_10303101',
    'Digital Magazines/Periodicals - viewable only - non subscription - with limited rights',
  ],
  [
    'txcd_10303102',
    'Digital Magazines/Periodicals - viewable only - non subscription - with permanent rights',
  ],
  [
    'txcd_10303104',
    'Digital Magazines/Periodicals - downloadable - non subscription - with limited rights',
  ],
  ['txcd_10304000', 'Digital Newspapers - downloadable - non subscription - with permanent rights'],
  ['txcd_10304001', 'Digital Newspapers - viewable only - non subscription - with limited rights'],
  [
    'txcd_10304002',
    'Digital Newspapers - viewable only - non subscription - with permanent rights',
  ],
  ['txcd_10304003', 'Digital Newspapers - downloadable - non subscription - with limited rights'],
  ['txcd_10304100', 'Digital Newspapers - downloadable - subscription - with conditional rights'],
  ['txcd_10304102', 'Digital Newspapers - viewable only - subscription - with conditional rights'],
  [
    'txcd_10305000',
    'Digital School Textbooks - downloaded - non subscription - with limited rights',
  ],
  [
    'txcd_10305001',
    'Digital School Textbooks - downloaded - non subscription - with permanent rights',
  ],
  ['txcd_10401000', 'Digital Audio Works - streamed - non subscription - with limited rights'],
  ['txcd_10401001', 'Digital Audio Works - downloaded - non subscription - with limited rights'],
  ['txcd_10401100', 'Digital Audio Works - downloaded - non subscription - with permanent rights'],
  ['txcd_10401200', 'Digital Audio Works - streamed - subscription - with conditional rights'],
  [
    'txcd_10402000',
    'Digital Audio Visual Works - streamed - non subscription - with limited rights',
  ],
  [
    'txcd_10402100',
    'Digital Audio Visual Works - downloaded - non subscription - with permanent rights',
  ],
  [
    'txcd_10402110',
    'Digital Audio Visual Works - downloaded - non subscription - with limited rights',
  ],
  [
    'txcd_10402200',
    'Digital Audio Visual Works - streamed - subscription - with conditional rights',
  ],
  [
    'txcd_10501000',
    'Digital Photographs/Images - downloaded - non subscription - with permanent rights',
  ],
  [
    'txcd_10503000',
    'Digital other news or documents - downloadable - non subscription - with permanent rights',
  ],
  [
    'txcd_10503001',
    'Digital other news or documents - downloadable - non subscription - with limited rights',
  ],
  [
    'txcd_10503002',
    'Digital other news or documents - downloadable - subscription - with conditional rights',
  ],
  [
    'txcd_10503003',
    'Digital other news or documents - viewable only - non subscription - with limited rights',
  ],
  [
    'txcd_10503004',
    'Digital other news or documents - viewable only - non subscription - with permanent rights',
  ],
  [
    'txcd_10503005',
    'Digital other news or documents - viewable only - subscription - with conditional rights',
  ],
  [
    'txcd_10504003',
    'Electronic software documentation or user manuals - Prewritten, electronic delivery',
  ],
  [
    'txcd_10505000',
    'Digital Finished Artwork - downloaded - non subscription - with limited rights',
  ],
  [
    'txcd_10505001',
    'Digital Finished Artwork - downloaded - non subscription - with permanent rights',
  ],
  [
    'txcd_10505002',
    'Digital Finished Artwork - downloaded - subscription - with conditional rights',
  ],
  ['txcd_10506000', 'Digital Greeting Cards - Audio Only'],
  ['txcd_10506001', 'Digital Greeting Cards - Audio Visual'],
  ['txcd_10506002', 'Digital Greeting Cards - Static text and/or images only'],
  ['txcd_10701100', 'Website Hosting'],
  ['txcd_10701400', 'Website Information Services - Business Use'],
  ['txcd_10701401', 'Website Information Services - Personal Use'],
  ['txcd_10701410', 'Electronically Delivered Information Services - Business Use'],
  ['txcd_10701411', 'Electronically Delivered Information Services - Personal Use'],
  [
    'txcd_10804001',
    'Digital Audio Visual Works - bundle - downloaded with permanent rights and streamed - subscription - with conditional rights',
  ],
  [
    'txcd_10804002',
    'Digital Audio Visual Works - bundle - downloaded with limited rights and streamed - non subscription',
  ],
  [
    'txcd_10804003',
    'Digital Audio Visual Works - bundle - downloaded with permanent rights and streamed - non subscription',
  ],
  [
    'txcd_10804010',
    'Digital Audio Works - bundle - downloaded with permanent rights and streamed - subscription - with conditional rights',
  ],
  ['txcd_20060058', 'Training Services - Self-study Web-based'],
  [
    'txcd_20060158',
    'On demand Online Courses - pre-recorded audio or audio visual content (streamed)',
  ],
  [
    'txcd_20060258',
    'On demand Online Courses - pre-recorded audio or audio visual content (streamed and downloadable)',
  ],
  [
    'txcd_20060358',
    'On demand Online Courses - written material content (viewable or viewable and downloadable)',
  ],
  [
    'txcd_37071001',
    'Software Maintenance Agreement - Optional, Prewritten, Electronic Delivery, Updates Only',
  ],
];
