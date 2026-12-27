import type { SubscriptionEffects } from './billing.types.js';

export const PROVIDER_CONFIGURATION_ID_PREFIX = 'bpc';
export const BILLING_CUSTOMER_ID_PREFIX = 'bcu';
export const WEBHOOK_EVENT_ID_PREFIX = 'bwe';
export const CHECKOUT_ID_PREFIX = 'chk';
export const BILLING_PURCHASE_ID_PREFIX = 'bpu';
export const BILLING_SUBSCRIPTION_ID_PREFIX = 'bsb';
export const SCHEDULED_ACTION_ID_PREFIX = 'bsa';
export const REVENUE_ENTRY_ID_PREFIX = 'bre';
export const DISCOUNT_ID_PREFIX = 'dsc';
export const PROMOTION_CODE_ID_PREFIX = 'pco';

export const CHECKOUT_MODES = ['payment', 'subscription'] as const;
// IMMEDIATE: prorated and invoiced now, applied once paid; NEXT_PERIOD: at the renewal.
export const PLAN_CHANGE_TIMINGS = ['IMMEDIATE', 'NEXT_PERIOD'] as const;
// TRIALING: in its free trial, until the first period is paid (#240).
export const BILLING_SUBSCRIPTION_STATUSES = ['TRIALING', 'ACTIVE', 'PAST_DUE', 'ENDED'] as const;
// Why a paid subscription ended: for the audit, never a different catalog mechanism.
// Why a paid subscription is canceled (#533), the list payment providers use.
export const CANCELLATION_REASONS = [
  'TOO_EXPENSIVE',
  'MISSING_FEATURES',
  'SWITCHED_SERVICE',
  'UNUSED',
  'CUSTOMER_SERVICE',
  'LOW_QUALITY',
  'TOO_COMPLEX',
  'OTHER',
] as const;
export const CANCELLATION_COMMENT_MAX_LENGTH = 500;

export const SUBSCRIPTION_END_REASONS = [
  'USER_CANCELLED',
  'PAYMENT_FAILURE',
  'PROVIDER_CANCELLED',
] as const;
export const SCHEDULED_ACTION_TYPES = ['PAYMENT_GRACE_EXPIRED'] as const;
export const SCHEDULED_ACTION_STATUSES = ['PENDING', 'DONE', 'CANCELLED'] as const;
export const DAY_IN_MS = 86_400_000;

// The revenue journal (#181): what the admin analytics are computed from. Money collected
// (a paid purchase, a subscription's first period at its checkout, a paid subscription invoice),
// and the moves of a subscription's monthly recurring revenue. A free trial starts and ends
// without revenue (#240): its first paid period converts it (TRIAL_CONVERTED) and starts the
// subscription (SUBSCRIPTION_STARTED, new MRR).
export const REVENUE_ENTRY_KINDS = [
  'PURCHASE_PAID',
  'SUBSCRIPTION_STARTED',
  'SUBSCRIPTION_PAID',
  'SUBSCRIPTION_CHANGED',
  'SUBSCRIPTION_CANCELED',
  'SUBSCRIPTION_ENDED',
  'TRIAL_STARTED',
  'TRIAL_CONVERTED',
  'TRIAL_ENDED',
] as const;
export const MONTHS_PER_YEAR = 12;

export const CHECKOUT_STATUSES = ['PENDING', 'PAID', 'FAILED', 'EXPIRED'] as const;
export const MAX_CHECKOUT_QUANTITY = 100;

// What a provider event means for Pilo, whatever the provider calls it: adapters translate
// their own event names, handlers only know these.
export const WEBHOOK_EVENT_KINDS = [
  'CHECKOUT_UPDATED',
  'CHECKOUT_PAYMENT_FAILED',
  'SUBSCRIPTION_UPDATED',
] as const;

// Adapters Pilo ships; an instance chooses one (ADR-009 § 8).
export const BILLING_PROVIDERS = ['stripe'] as const;
export const PROVIDER_MODES = ['PAYMENT_PROCESSOR', 'MERCHANT_OF_RECORD'] as const;
// Who registered a configuration's webhook endpoint at the provider: Pilo, from the admin's
// public base URL, or the admin, giving its signing secret by hand (ADR-016).
export const WEBHOOK_SOURCES = ['CREATED', 'MANUAL'] as const;
// ACTIVE takes new payments; DISCONNECTED keeps its obligations only; RETIRED has none left.
export const PROVIDER_CONFIGURATION_STATUSES = ['ACTIVE', 'DISCONNECTED', 'RETIRED'] as const;

export const REFUND_POLICIES = ['FULL_REFUND_REFUNDS_PURCHASE', 'RECORD_ONLY'] as const;
export const CANCELLATION_TIMINGS = ['END_OF_PERIOD', 'IMMEDIATE'] as const;
export const DEFAULT_GRACE_PERIOD_DAYS = 7;
export const MAX_GRACE_PERIOD_DAYS = 60;
export const URL_TEMPLATE_MAX_LENGTH = 500;
// The seller's details printed on the invoices of one-time purchases (#509), at most this long
// each: together they stay well under the provider's footer limit.
export const INVOICE_ISSUER_MAX_LENGTHS = {
  legalName: 200,
  address: 500,
  taxId: 50,
  legalNotice: 2000,
} as const;
// Replaced by the checkout id in the return URLs.
export const CHECKOUT_ID_PLACEHOLDER = '{checkoutId}';
export const ORGANIZATION_ID_PLACEHOLDER = '{organizationId}';

export const WEBHOOK_EVENT_STATUSES = ['RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED'] as const;
export const WEBHOOK_ERROR_MAX_LENGTH = 500;
export const SECRET_MAX_LENGTH = 500;
// Chosen by the SaaS before it registers the webhook endpoint at its provider: it addresses the
// configuration in the webhook URL, so every configuration keeps receiving its own events.
export const CONFIGURATION_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{1,49}$/;
export const WEBHOOK_PATH_PREFIX = '/v1/billing/webhooks';
// A configuration key Pilo chooses when the admin gives none: `<provider>-<random>`.
export const GENERATED_KEY_RANDOM_BYTES = 4;
export const PUBLIC_BASE_URL_MAX_LENGTH = 500;
export const EXTERNAL_ID_MAX_LENGTH = 255;

// What a provider price must say exactly like the catalog price it is mapped to.
// Who made the provider's price a catalog price is mapped to (#437): Pilo, by publishing the
// catalog price, or the admin, by linking a price that already existed at the provider.
export const PRICE_MAPPING_ORIGINS = ['CREATED', 'MANUAL'] as const;

// How a provider configuration handles tax on new checkouts (#437, ADR-023):
// - none: nothing is asked of the provider;
// - provider_tax: the SaaS stays the seller; the provider computes tax from the buyer's address
//   and collects a business tax id;
// - merchant_of_record: the provider is the seller, and handles tax itself.
export const TAX_HANDLINGS = ['none', 'provider_tax', 'merchant_of_record'] as const;
// Whether tax is added on top of a catalog price, or included in it.
export const PRICE_TAX_BEHAVIORS = ['exclusive', 'inclusive'] as const;
// What a provider's price says about it; `unspecified`: nothing.
export const PROVIDER_PRICE_TAX_BEHAVIORS = ['unspecified', ...PRICE_TAX_BEHAVIORS] as const;
// What a provider can say about tax on the account: set up, not set up, or it cannot tell.
export const PROVIDER_TAX_STATES = ['READY', 'NOT_CONFIGURED', 'UNKNOWN'] as const;
export const PRODUCT_TAX_CODE_MAX_LENGTH = 100;
export const PRODUCT_TAX_CODE_ID_PREFIX = 'btc';
// Why a catalog price cannot be published to the provider (`details.reason`).
export const PRICE_NOT_PUBLISHABLE_REASONS = [
  // The price or its product is not offered any more.
  'INACTIVE',
  // The admin linked a price by hand: Pilo creates none beside it.
  'LINKED_MANUALLY',
] as const;
// What publishing a catalog price did.
export const PUBLICATION_OUTCOMES = ['PUBLISHED', 'UNCHANGED', 'SKIPPED', 'FAILED'] as const;

// Importing what the provider already sells into the catalog (#437, ADR-023 § 6).
// A billing interval a provider may bill at; the catalog holds months and years only.
export const PROVIDER_INTERVALS = ['day', 'week', 'month', 'year'] as const;
// What a provider's price does beyond « an amount per unit, once or per period »: the catalog
// has no such price, so none can say the same thing.
export const PROVIDER_PRICE_SHAPES = [
  // Billed on reported usage, not on a quantity.
  'USAGE_BASED',
  // The unit amount depends on the quantity.
  'TIERED',
  // The quantity is divided before it is billed (packages).
  'QUANTITY_TRANSFORMED',
  // The buyer chooses the amount.
  'CUSTOMER_CHOSEN_AMOUNT',
  // Not a whole number of minor units.
  'FRACTIONAL_AMOUNT',
  // It also holds amounts in other currencies than its own.
  'MULTI_CURRENCY',
] as const;
// Why a provider's price cannot be imported (`reason`).
export const PRICE_IMPORT_REFUSALS = [
  // A catalog price is mapped to it already.
  'ALREADY_LINKED',
  // Pilo created it for a catalog price: that price is published again, never imported.
  'CREATED_BY_PILO',
  'PRODUCT_INACTIVE',
  'PRICE_INACTIVE',
  ...PROVIDER_PRICE_SHAPES,
  // What the catalog cannot hold: a period in days or weeks, too many of them, an amount
  // beyond its limit, a currency it refuses.
  'INTERVAL_UNSUPPORTED',
  'INTERVAL_COUNT_UNSUPPORTED',
  'AMOUNT_UNSUPPORTED',
  'CURRENCY_UNSUPPORTED',
  // The configuration's tax handling requires another tax behaviour of its prices.
  'TAX_BEHAVIOR_MISMATCH',
] as const;
// A provider's price as the catalog knows it: mapped to a catalog price, created by Pilo for
// one (and no longer mapped), or unknown to Pilo.
export const PROVIDER_PRICE_STATUSES = ['LINKED', 'CREATED_BY_PILO', 'NEW'] as const;
export const IMPORT_OUTCOMES = ['IMPORTED', 'UNCHANGED', 'SKIPPED', 'FAILED'] as const;
// What the catalog refused of an imported product or price (`details.reason`).
export const CATALOG_ENTRY_REFUSALS = [
  'PRODUCT_KEY_TAKEN',
  'PRODUCT_INVALID',
  'PRODUCT_NOT_FOUND',
  'MARKET_NOT_FOUND',
  'PRICE_CADENCE_TAKEN',
  'PRICE_INVALID',
] as const;
// Provider prices one import request may select: each costs two provider calls, made one after
// the other.
export const IMPORT_SELECTION_MAX = 50;
// The catalog's product key (letters, digits, `_`, `.`, `-`; 50 at most), as an import derives
// one from the provider's product name.
export const IMPORTED_PRODUCT_KEY_MAX_LENGTH = 50;
// How many numbered keys are tried when the derived one is taken (`pro`, `pro-2`, …).
export const IMPORTED_PRODUCT_KEY_ATTEMPTS = 20;
// The catalog kind of a product an import creates, unless the admin names another.
export const IMPORTED_PRODUCT_KIND = 'plan';
export const IMPORTED_PRODUCT_NAME_MAX_LENGTH = 100;

export const COMPARED_PRICE_FIELDS = [
  'type',
  'currency',
  'amount',
  'interval',
  'intervalCount',
  'active',
] as const;

// What a convergence changes when nothing moved.
export const NO_SUBSCRIPTION_EFFECTS: Readonly<SubscriptionEffects> = {
  advance: null,
  change: null,
  end: null,
  pastDue: false,
  recovered: false,
};

// What billing tells the customer's systems, because only billing sees it (ADR-018 § 2): a failed
// renewal, a cancellation asked at the provider, and a checkout that expired. The catalog reports
// everything else about subscriptions and purchases.
export const BILLING_OUTBOUND_EVENT_TYPES = [
  'subscription.past_due',
  'subscription.canceled',
  'subscription.resumed',
  'checkout.expired',
] as const;

// Discounts and promotion codes (ADR-017 § 1). The value and duration of a discount never change
// once created; its name, limit, expiry and products do.
export const DISCOUNT_DURATIONS = ['ONCE', 'REPEATING', 'FOREVER'] as const;
export const DISCOUNT_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export const DISCOUNT_NAME_MAX_LENGTH = 100;
export const DISCOUNT_PERCENT_RANGE = { min: 1, max: 100 } as const;
// Minor units, like a catalog price.
export const DISCOUNT_AMOUNT_MAX = 100_000_000_00;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;
export const DISCOUNT_REPEATING_MONTHS_MAX = 120;
export const DISCOUNT_PRODUCTS_MAX = 100;
export const REDEMPTION_LIMIT_MAX = 1_000_000;
// What a buyer types: compared without case, unique in the instance.
export const PROMOTION_CODE_PATTERN = /^[A-Za-z0-9_-]{3,40}$/;
// Why a promotion code was refused at checkout (`details.reason` of PROMOTION_CODE_INVALID).
export const PROMOTION_CODE_REFUSALS = [
  'NOT_FOUND',
  'ARCHIVED',
  'EXPIRED',
  'LIMIT_REACHED',
  'PRODUCT_NOT_ELIGIBLE',
  'CURRENCY_MISMATCH',
  'ZERO_AMOUNT',
  // A ONCE discount on a sale that starts with a free trial: the trial's free first invoice
  // would take it (#240).
  'TRIAL_CONFLICT',
] as const;
// A redemption holds a place while its checkout is pending, and counts once it is paid.
export const REDEMPTION_STATUSES = ['RESERVED', 'REDEEMED'] as const;
export const REDEMPTION_ID_PREFIX = 'rdm';
export const COUPON_MAPPING_ID_PREFIX = 'cpm';
// The provider rounds a percentage of the subtotal on its side; a paid amount within this many
// minor units of the frozen one is the same sale.
export const DISCOUNT_ROUNDING_TOLERANCE = 1;

// Checkout links (ADR-017 § 4): records the SaaS's app resolves, never pages.
export const CHECKOUT_LINK_ID_PREFIX = 'cln';
// Random bytes of a link's token, written in base64url.
export const CHECKOUT_LINK_TOKEN_BYTES = 18;
export const CHECKOUT_LINK_NAME_MAX_LENGTH = 100;
// Replaced by a link's token in checkoutLinkUrlTemplate.
export const CHECKOUT_LINK_TOKEN_PLACEHOLDER = '{token}';
// Why a link may not start a checkout now (`reason` of its read).
export const CHECKOUT_LINK_REFUSALS = [
  'ARCHIVED',
  'EXPIRED',
  'NOT_SELLABLE',
  'PROMOTION_CODE_INVALID',
] as const;
