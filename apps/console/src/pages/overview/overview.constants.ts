import type { RouteName } from '@/app/routes.types';
import type { StatusTone } from '@/components/patterns/patterns.types';
import type {
  AnalyticsInterval,
  AnalyticsPeriod,
  AttentionItem,
  CheckState,
  MetricId,
  MovementEffect,
  MrrMovement,
  OverviewAction,
  OverviewRead,
  OverviewSourceName,
  ReadyStepId,
  SetupPlace,
} from './overview.types';

// The overview's sources, read in parallel from the admin API. The subscriptions list is read for
// its counts only (the past-due ones): one row is enough. The sales figures come from the analytics
// read (ANALYTICS_PATH), made apart since it follows the chosen period.
export const OVERVIEW_READS: Readonly<Record<OverviewSourceName, OverviewRead>> = {
  email: { path: '/v1/admin/email/settings', pick: 'body' },
  identity: { path: '/v1/admin/identity/settings', pick: 'body' },
  products: { path: '/v1/admin/catalog/products', pick: 'items' },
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
};

export const OVERVIEW_SOURCE_NAMES = Object.keys(OVERVIEW_READS) as OverviewSourceName[];

// The overview's cache keys: every source under one root, so a refresh asks them all again.
export const OVERVIEW_QUERY_KEY = ['overview'] as const;
export const HEALTH_QUERY_KEY = ['overview', 'health'] as const;

// Where each block's button leads. A write action is hidden from a read-only admin.
export const OVERVIEW_ACTIONS = {
  emails: { route: 'emailSettings', write: false },
  signIn: { route: 'signInSettings', write: false },
  product: { route: 'productNew', write: true },
  payments: { route: 'paymentSettings', write: false },
  apiKey: { route: 'apiKeyNew', write: true },
  webhooks: { route: 'webhookEvents', write: false },
  pastDue: { route: 'salesSubscriptions', write: false },
} as const satisfies Readonly<Record<string, OverviewAction>>;

// A new instance until the product is wired and can sell: a product and an API key. What is left of
// the rest then shows as needing attention.
export const READY_WHEN: readonly ReadyStepId[] = ['product', 'apiKey'];

// The webhook inbox answers one page of this many events: a full page may hide more failures.
export const WEBHOOK_EVENTS_PAGE = 100;

// A component's state on the health line: its dot, and the colour of its word.
export const CHECK_DOTS: Readonly<Record<CheckState, string>> = {
  operational: 'bg-success',
  down: 'bg-destructive',
  unknown: 'bg-muted-foreground/50',
};
export const CHECK_TEXT: Readonly<Record<CheckState, string>> = {
  operational: 'text-success-foreground',
  down: 'text-destructive',
  unknown: 'text-foreground-secondary',
};

// An item to look at: its icon tile's colours and its count's badge, by how serious it is.
export const ATTENTION_TILES: Readonly<Record<AttentionItem['tone'], string>> = {
  danger: 'bg-destructive-soft text-destructive',
  warning: 'bg-warning-soft text-warning-foreground',
};
export const ATTENTION_BADGES: Readonly<Record<AttentionItem['tone'], StatusTone>> = {
  danger: 'danger',
  warning: 'warning',
};

// How each part of the MRR movement reads: a gain in green, a loss in red, the net by its sign.
export const MOVEMENT_EFFECTS: Readonly<Record<keyof MrrMovement, MovementEffect>> = {
  new: 'gain',
  expansion: 'gain',
  contraction: 'loss',
  churned: 'loss',
  net: 'net',
};

// The setup items' places in the console, each with the page that sets it.
export const SETUP_PLACE_ROUTES = {
  emails: 'emailSettings',
  signIn: 'signInSettings',
  payments: 'paymentSettings',
  organizations: 'organizationSettings',
  products: 'products',
} as const satisfies Readonly<Record<SetupPlace, RouteName>>;

export const ANALYTICS_PATH = '/v1/admin/analytics';
export const ANALYTICS_QUERY_KEY = [...OVERVIEW_QUERY_KEY, 'analytics'] as const;

// The periods the analytics read takes, in the selector's order; the address keeps the choice.
export const ANALYTICS_PERIODS: readonly AnalyticsPeriod[] = ['today', '7d', '30d', '3m', '12m'];
export const DEFAULT_PERIOD: AnalyticsPeriod = '30d';
export const PERIOD_PARAM = 'period';

// A range of days instead of a period (YYYY-MM-DD, both inclusive), the buckets' size and a product,
// each kept in the address too.
export const FROM_PARAM = 'from';
export const TO_PARAM = 'to';
export const INTERVAL_PARAM = 'interval';
export const PRODUCT_PARAM = 'product';
export const ANALYTICS_INTERVALS: readonly AnalyticsInterval[] = ['day', 'week', 'month'];
export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// The KPI tiles, in order.
export const METRIC_IDS: readonly MetricId[] = [
  'mrr',
  'revenue',
  'activeSubscriptions',
  'newSubscriptions',
  'churnRate',
  'checkoutConversion',
  'trialConversion',
];

// The KPIs drawn as chart cards (two per row); the rates sit beside the figures they come from:
// the churn under the MRR movement, the conversion with the checkouts.
export const CHART_METRIC_IDS: readonly MetricId[] = [
  'mrr',
  'revenue',
  'activeSubscriptions',
  'newSubscriptions',
];

// The list behind a tile's « View all », when it has one.
export const METRIC_ROUTES: Partial<Readonly<Record<MetricId, RouteName>>> = {
  mrr: 'salesSubscriptions',
  revenue: 'salesPurchases',
  activeSubscriptions: 'salesSubscriptions',
  newSubscriptions: 'salesSubscriptions',
  checkoutConversion: 'salesCheckouts',
  trialConversion: 'salesSubscriptions',
};

// Rates as percentages: one decimal at most.
export const PERCENT_DIGITS = 1;

// A sparkline needs two points to draw a line.
export const SPARK_MIN_POINTS = 2;

// The MRR movement's parts, in the order they add up to the net.
export const MOVEMENT_IDS: readonly (keyof MrrMovement)[] = [
  'new',
  'expansion',
  'contraction',
  'churned',
  'net',
];
