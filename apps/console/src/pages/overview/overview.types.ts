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
export interface Offer {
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
  active: number;
  past_due: number;
  ending: number;
  ended: number;
  endedRecently: number;
}
export interface PurchaseCounts {
  completed: number;
  refunded: number;
  purchasedRecently: number;
}

// Each source the overview reads; one the admin's role cannot read (or that fails) is absent.
export interface OverviewSources {
  email?: EmailSettings;
  identity?: IdentitySettings;
  offers?: Offer[];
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
  purchases?: PurchaseCounts;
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

export type ReadyStepId = 'emails' | 'signIn' | 'offer' | 'payments' | 'apiKey';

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
  | 'firstOffer';

export type SetupPlace = 'emails' | 'signIn' | 'payments' | 'organizations' | 'offers';

export interface SetupItem {
  id: SetupItemId;
  done: boolean;
  place: SetupPlace;
}

export type FigureId =
  | 'subscriptions'
  | 'pastDue'
  | 'ended'
  | 'purchases'
  | 'offers'
  | 'groups'
  | 'markets'
  | 'meters'
  | 'apiKeys';

// A figure card: its value, an optional caption (key and params) and the list it opens.
export interface Figure {
  id: FigureId;
  value: number;
  caption?: { key: string; count?: number; params?: Readonly<Record<string, string | number>> };
  route: RouteName;
}
