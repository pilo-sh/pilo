import type { StatusTone } from '@/components/patterns/patterns.types';
import type {
  ActivityFilter,
  AccessFilter,
  AccountAccess,
  CancelTiming,
  CancellationReason,
  ChangeTiming,
  CommerceFilter,
  CommerceStatus,
  LedgerKind,
  OrganizationSort,
  PurchaseStatus,
  SubscriptionStateKey,
} from './customers.types';

export const CUSTOMERS_API = {
  accounts: '/v1/admin/accounts',
  organizations: '/v1/admin/organizations',
  subscriptions: '/v1/admin/subscriptions',
  billingOrganizations: '/v1/admin/billing/organizations',
  purchases: '/v1/admin/purchases',
  catalogProducts: '/v1/admin/catalog/products',
  catalogGroups: '/v1/admin/catalog/groups',
  catalogMarkets: '/v1/admin/catalog/markets',
} as const;

// What the API takes as an organization's logo (ADR-026): checked before sending, the API says
// the same (LOGO_FORMAT_UNSUPPORTED, PAYLOAD_TOO_LARGE).
export const LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
export const LOGO_MAX_BYTES = 256 * 1024;

// Query keys: every read of an organization starts with its id, so a write refreshes them together.
export const CUSTOMERS_KEYS = {
  accounts: ['customers', 'accounts'] as const,
  accountOrganizations: (id: string) => ['customers', 'account', id, 'organizations'] as const,
  organizations: ['customers', 'organizations'] as const,
  organization: (id: string) => ['customers', 'organization', id] as const,
  catalog: ['customers', 'catalog'] as const,
} as const;

export const ACCOUNT_ACCESS_TONES: Readonly<Record<AccountAccess, StatusTone>> = {
  GRANTED: 'success',
  WAITLIST: 'warning',
};

// The accounts list's chips.
export const ACCESS_FILTERS: readonly AccessFilter[] = ['ALL', 'GRANTED', 'WAITLIST', 'SUSPENDED'];

// The chip that keeps suspended accounts: it filters on status, the others on access.
export const SUSPENDED_FILTER = 'SUSPENDED' satisfies AccessFilter;

// The tone of a suspended account's badge, in place of its access.
export const SUSPENDED_TONE: StatusTone = 'danger';

// The sign-in method of an account with a password; the others are OAuth provider ids.
export const PASSWORD_METHOD = 'password';

// Providers whose name a capital first letter would misspell; others read « Google ».
export const PROVIDER_NAMES: Readonly<Record<string, string>> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  linkedin: 'LinkedIn',
};

// Within a week, a last sign-in reads « 3 days ago »; older, its date.
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
export const RELATIVE_DAYS = 7;

// The organizations list's orders (#532); the money ones need a currency.
export const ORGANIZATION_SORTS: readonly OrganizationSort[] = ['created', 'mrr', 'revenue'];

// The organizations list's chips, in the design's order.
export const COMMERCE_FILTERS: readonly CommerceFilter[] = ['ALL', 'SUBSCRIBED', 'FREE', 'AT_RISK'];

export const COMMERCE_STATUS_TONES: Readonly<Record<CommerceStatus, StatusTone>> = {
  SUBSCRIBED: 'success',
  AT_RISK: 'warning',
  FREE: 'neutral',
};

export const SUBSCRIPTION_STATE_TONES: Readonly<Record<SubscriptionStateKey, StatusTone>> = {
  active: 'success',
  ends: 'warning',
  ended: 'neutral',
};

export const PURCHASE_STATUS_TONES: Readonly<Record<PurchaseStatus, StatusTone>> = {
  completed: 'success',
  refunded: 'neutral',
};

// The activity types the console names (ADR-021), with their tone; another type shows as sent.
export const ACTIVITY_TONES: Readonly<Record<string, StatusTone>> = {
  'subscription.started': 'success',
  'subscription.renewed': 'neutral',
  'subscription.changed': 'info',
  'subscription.past_due': 'warning',
  'subscription.canceled': 'warning',
  'subscription.resumed': 'success',
  'subscription.ended': 'neutral',
  'purchase.completed': 'success',
  'purchase.refunded': 'warning',
  'member.joined': 'success',
  'member.role_changed': 'info',
  'member.removed': 'warning',
  'invitation.sent': 'neutral',
  'project.created': 'success',
  'project.deleted': 'warning',
  'credits.granted': 'success',
};

// The activity list's filter, in this order (ADR-021 § 3).
export const ACTIVITY_FILTERS: readonly ActivityFilter[] = [
  'ALL',
  'sales',
  'members',
  'credits',
  'projects',
];

// Credits in activity data are in millionths (1 credit = 1 000 000).
export const CREDIT_MICROS = 1_000_000;

// The members and projects read to name what the activity mentions: pages of the largest size,
// up to this many pages.
export const LIST_PAGE_SIZE = 100;
export const LIST_MAX_PAGES = 10;

// An id nothing resolves is shown by its end: « …x7k2m9 ».
export const SHORT_ID_LENGTH = 6;

export const LEDGER_KIND_TONES: Readonly<Record<LedgerKind, StatusTone>> = {
  grant: 'success',
  consumption: 'neutral',
  expiry: 'warning',
  adjustment: 'neutral',
};

// When a subscription stops (libs/domains/catalog, CANCEL_TIMINGS): at the end of the period paid
// for (the default), or now.
export const CANCEL_TIMINGS: readonly CancelTiming[] = ['END_OF_PERIOD', 'IMMEDIATE'];

// Why a subscription stops (#533), in the API's order; the comment beside it, 500 characters at most.
export const CANCELLATION_REASONS: readonly CancellationReason[] = [
  'TOO_EXPENSIVE',
  'MISSING_FEATURES',
  'SWITCHED_SERVICE',
  'UNUSED',
  'CUSTOMER_SERVICE',
  'LOW_QUALITY',
  'TOO_COMPLEX',
  'OTHER',
];
export const CANCELLATION_COMMENT_MAX_LENGTH = 500;
export const CHANGE_TIMINGS: readonly ChangeTiming[] = ['IMMEDIATE', 'NEXT_PERIOD'];

// How many of an add-on a subscription or a purchase takes (libs/domains/catalog, QUANTITY_MAX).
export const QUANTITY_MAX = 10_000;

// A grant of credits by hand (libs/domains/usage, MAX_CREDITS and GRANT_REASON_MAX_LENGTH): a
// positive amount with up to 6 decimals, and why.
export const GRANT_CREDITS_MAX = 1_000_000_000;
export const GRANT_CREDITS_PATTERN = /^\d+([.,]\d{1,6})?$/;
export const GRANT_REASON_MAX_LENGTH = 200;

// The ledger's pages (libs/domains/usage, LEDGER_PAGE_SIZE): a full page may have older entries.
export const LEDGER_PAGE_SIZE = 100;
// The usage events' pages (#534): a full page may have older events.
export const USAGE_EVENTS_PAGE_SIZE = 50;
// Without a credit period, the usage tab totals the last days.
export const USAGE_FALLBACK_DAYS = 30;

// Credits keep up to 6 decimals.
export const CREDIT_DIGITS = 6;

// How long typing pauses before a list searches.
export const SEARCH_DELAY_MS = 300;

// The credits tab opens its grant sheet at once with this in its address (the organization menu).
export const GRANT_CREDITS_PARAM = 'grant';

// An organization's name, as the API takes it (libs/domains/organizations, organizations.constants.ts).
export const ORGANIZATION_NAME_MAX_LENGTH = 100;
