import type { RouteName } from '@/app/routes.types';
import type { StatusTone } from '@/components/patterns/patterns.types';
import type {
  CheckState,
  OverviewAction,
  OverviewRead,
  OverviewSourceName,
  ReadyStepId,
  SetupPlace,
} from './overview.types';

// The overview's sources, read in parallel from the admin API (it has no summary endpoint). The
// sales lists are read for their counts only: one row is enough.
export const OVERVIEW_READS: Readonly<Record<OverviewSourceName, OverviewRead>> = {
  email: { path: '/v1/admin/email/settings', pick: 'body' },
  identity: { path: '/v1/admin/identity/settings', pick: 'body' },
  offers: { path: '/v1/admin/catalog/offers', pick: 'items' },
  groups: { path: '/v1/admin/catalog/groups', pick: 'items' },
  markets: { path: '/v1/admin/catalog/markets', pick: 'items' },
  meters: { path: '/v1/admin/usage/meters', pick: 'items' },
  apiKeys: { path: '/v1/admin/api-keys', pick: 'items' },
  provider: { path: '/v1/admin/billing/provider', pick: 'body' },
  billing: { path: '/v1/admin/billing/settings', pick: 'body' },
  failedWebhooks: { path: '/v1/admin/billing/webhook-events?status=FAILED', pick: 'items' },
  organizations: { path: '/v1/admin/organizations/settings', pick: 'body' },
  projects: { path: '/v1/admin/projects/settings', pick: 'body' },
  subscriptions: { path: '/v1/admin/sales/subscriptions?limit=1', pick: 'counts' },
  purchases: { path: '/v1/admin/sales/purchases?limit=1', pick: 'counts' },
};

export const OVERVIEW_SOURCE_NAMES = Object.keys(OVERVIEW_READS) as OverviewSourceName[];

// The overview's cache keys: every source under one root, so a refresh asks them all again.
export const OVERVIEW_QUERY_KEY = ['overview'] as const;
export const HEALTH_QUERY_KEY = ['overview', 'health'] as const;

// Where each block's button leads. A write action is hidden from a read-only admin.
export const OVERVIEW_ACTIONS = {
  emails: { route: 'emailSettings', write: false },
  signIn: { route: 'signInSettings', write: false },
  offer: { route: 'offerNew', write: true },
  payments: { route: 'paymentSettings', write: false },
  apiKey: { route: 'apiKeyNew', write: true },
  webhooks: { route: 'webhookEvents', write: false },
  pastDue: { route: 'salesSubscriptions', write: false },
} as const satisfies Readonly<Record<string, OverviewAction>>;

// A new instance until the product is wired and can sell: an offer and an API key. What is left of
// the rest then shows as needing attention.
export const READY_WHEN: readonly ReadyStepId[] = ['offer', 'apiKey'];

// The webhook inbox answers one page of this many events: a full page may hide more failures.
export const WEBHOOK_EVENTS_PAGE = 100;

export const CHECK_TONES: Readonly<Record<CheckState, StatusTone>> = {
  operational: 'success',
  down: 'danger',
  unknown: 'neutral',
};

// The setup items' places in the console, each with the page that sets it.
export const SETUP_PLACE_ROUTES = {
  emails: 'emailSettings',
  signIn: 'signInSettings',
  payments: 'paymentSettings',
  organizations: 'organizationSettings',
  offers: 'offers',
} as const satisfies Readonly<Record<SetupPlace, RouteName>>;
