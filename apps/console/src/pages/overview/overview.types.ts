import type { TrendKind, TrendPoint } from '@/components/patterns/patterns.types';
import type { RouteName } from '@/app/routes.types';

// A health check's answer: not answered yet, answered, or failed.
export type CheckState = 'unknown' | 'operational' | 'down';

// The instance's health as its API reports it, and when it was last asked.
export interface InstanceHealth {
  api: CheckState;
  database: CheckState;
  checkedAt: Date | null;
}

export interface Page<T> {
  items: T[];
}

// The API shapes the overview reads, only the fields it uses (apps/api/openapi.json).
export interface EmailSettings {
  configured: boolean;
}
export interface IdentitySettings {
  passwordResetUrlTemplate: string | null;
}
export interface Product {
  key: string;
  active: boolean;
}
export interface Group {
  key: string;
}
export interface Market {
  key: string;
  active: boolean;
}
export interface Meter {
  key: string;
  active: boolean;
}
export interface ApiKey {
  id: string;
  revokedAt: string | null;
  expiresAt: string | null;
}
export interface PaymentProvider {
  configured: boolean;
  provider: string | null;
  mode: 'PAYMENT_PROCESSOR' | 'MERCHANT_OF_RECORD' | null;
}
export interface BillingSettings {
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  portalReturnUrlTemplate: string | null;
}
export interface WebhookEvent {
  id: string;
}
export interface InvitationSettings {
  invitationUrlTemplate: string | null;
}
export interface SubscriptionCounts {
  past_due: number;
}

// Each source the overview reads; one the admin's role cannot read (or that fails) is absent.
export interface OverviewSources {
  email?: EmailSettings;
  identity?: IdentitySettings;
  products?: Product[];
  groups?: Group[];
  markets?: Market[];
  meters?: Meter[];
  apiKeys?: ApiKey[];
  provider?: PaymentProvider;
  billing?: BillingSettings;
  failedWebhooks?: WebhookEvent[];
  organizations?: InvitationSettings;
  projects?: InvitationSettings;
  subscriptions?: SubscriptionCounts;
}

export type OverviewSourceName = keyof OverviewSources;

// How a source is read: its path, and whether the overview keeps the page's items or its counts.
export interface OverviewRead {
  path: string;
  pick: 'body' | 'items' | 'counts';
}

// Where a block's button leads, and whether it is a write the admin's role must allow.
export interface OverviewAction {
  route: RouteName;
  write: boolean;
}

export type ReadyStepId = 'emails' | 'signIn' | 'product' | 'payments' | 'apiKey';

export interface ReadyStep {
  id: ReadyStepId;
  done: boolean;
  optional: boolean;
  action: OverviewAction;
}

export type AttentionId = 'webhooks' | 'pastDue' | 'emails' | 'passwordReset';

export interface AttentionItem {
  id: AttentionId;
  // danger: something fails; warning: something is left to configure.
  tone: 'danger' | 'warning';
  count?: number;
  action: OverviewAction;
}

export type SetupItemId =
  | 'emails'
  | 'passwordReset'
  | 'payments'
  | 'checkoutPages'
  | 'portalPage'
  | 'organizationInvitation'
  | 'projectInvitation'
  | 'firstProduct';

export type SetupPlace = 'emails' | 'signIn' | 'payments' | 'organizations' | 'products';

export interface SetupItem {
  id: SetupItemId;
  done: boolean;
  place: SetupPlace;
}

export type FigureId = 'products' | 'groups' | 'markets' | 'meters' | 'apiKeys';

// A figure card: its value, an optional caption (key and params) and the list it opens.
export interface Figure {
  id: FigureId;
  value: number;
  caption?: { key: string; count?: number; params?: Readonly<Record<string, string | number>> };
  route: RouteName;
}

// GET /v1/admin/analytics (apps/api/openapi.json).
export type AnalyticsPeriod = 'today' | '7d' | '30d' | '3m' | '12m';
export type AnalyticsInterval = 'day' | 'week' | 'month';

// What the analytics read asks: a preset period, or a range of UTC days (both inclusive, as
// YYYY-MM-DD); the buckets' size (null lets the API choose) and a product (empty for all).
export type AnalyticsQuery = (
  | { period: AnalyticsPeriod; from?: undefined; to?: undefined }
  | { period: null; from: string; to: string }
) & { interval?: AnalyticsInterval | null; productId?: string };

// An amount in a currency's minor unit; a list holds one per currency, never converted. An empty
// list means zero.
export interface Money {
  currency: string;
  amount: number;
}

// A figure over the period, and over the previous period of the same length.
export interface Comparison<T> {
  current: T;
  previous: T;
}

export interface MrrMovement {
  new: Money[];
  expansion: Money[];
  // Contraction and churned are positive amounts that lower the MRR.
  contraction: Money[];
  churned: Money[];
  net: Money[];
}

export interface AnalyticsPoint {
  start: string;
  mrr: Money[];
  activeSubscriptions: number;
  revenue: Money[];
  newSubscriptions: number;
  churnedSubscriptions: number;
}

export interface Analytics {
  // Null for a range of days; `to` is then the next midnight, or now when the range reaches today.
  period: AnalyticsPeriod | null;
  from: string;
  to: string;
  previousFrom: string;
  bucket: AnalyticsInterval;
  // The products the figures are filtered on, empty for all.
  productIds: string[];
  currencies: string[];
  mrr: Comparison<Money[]>;
  committedMrr: Money[];
  arpu: Money[];
  revenue: Comparison<Money[]>;
  mrrMovement: MrrMovement;
  activeSubscriptions: Comparison<number>;
  newSubscriptions: Comparison<number>;
  canceledSubscriptions: Comparison<number>;
  churnedSubscriptions: Comparison<number>;
  churnRate: Comparison<number | null>;
  checkoutsStarted: Comparison<number>;
  checkoutsPaid: Comparison<number>;
  checkoutConversion: Comparison<number | null>;
  // Trials begun in the period, those that ended paid, and that share (null when none settled).
  trialsStarted: Comparison<number>;
  trialConversions: Comparison<number>;
  trialConversionRate: Comparison<number | null>;
  notCollected: Comparison<Money[]>;
  series: AnalyticsPoint[];
}

// A figure's move against the previous period: its relative change (null when the previous value
// is zero or unknown), the arrow and what the move means.
export interface Change {
  ratio: number | null;
  trend?: 'up' | 'down' | 'flat';
  tone: 'positive' | 'negative' | 'neutral';
}

// Whether a figure going up is good news (revenue) or bad news (churn).
export type Direction = 'higherIsBetter' | 'lowerIsBetter';

export type MetricId =
  | 'mrr'
  | 'revenue'
  | 'activeSubscriptions'
  | 'newSubscriptions'
  | 'churnRate'
  | 'checkoutConversion'
  | 'trialConversion';

// One line of a tile: a currency's amount (or a count, or a rate) and its change.
export interface MetricLine {
  key: string;
  value: string;
  change: Change;
}

// A tile as shown: its lines (one per currency for money), a caption, a sparkline and its list.
export interface MetricView {
  id: MetricId;
  lines: MetricLine[];
  caption?: string;
  spark?: { points: TrendPoint[]; kind: TrendKind; currency?: string };
  route?: RouteName;
}

// How a part of the MRR movement moves the MRR: it adds, it takes away, or it is the sum.
export type MovementEffect = 'gain' | 'loss' | 'net';
