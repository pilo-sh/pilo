import type {
  GRANT_ORIGINS,
  LEDGER_KINDS,
  RESERVATION_POLICIES,
  RESERVATION_STATUSES,
} from './usage.constants.js';

export type LedgerKind = (typeof LEDGER_KINDS)[number];
export type GrantOrigin = (typeof GRANT_ORIGINS)[number];
export type Dimensions = Record<string, string>;

export interface MeterState {
  key: string;
  unit: string;
  description: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UsageSourceState {
  key: string;
  displayName: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// An API key allowed to report for a source: the source is the stable identity, the key a
// rotating credential. A key reports for one source at most.
export interface SourceCredentialState {
  apiKeyId: string;
  sourceKey: string;
  createdAt: Date;
}

export interface RatingRule {
  meter: string;
  dimensions: Dimensions;
  // Micro-credits per unit.
  rateMicro: number;
  priority: number;
}

export interface PricingVersionState {
  number: number;
  rules: RatingRule[];
  publishedAt: Date;
}

export interface UsageItemInput {
  meter: string;
  quantity: number;
  dimensions: Dimensions;
}

export interface RatedItem {
  meter: string;
  // Quantity in millionths (42.5 seconds = 42 500 000).
  quantityMicro: number;
  dimensions: Dimensions;
  // null when no rule applies (reporting-only meter).
  rateMicro: number | null;
  costMicro: number;
}

export interface UsageEventState {
  id: string;
  organizationId: string;
  source: string;
  externalId: string;
  projectId: string | null;
  occurredAt: Date;
  items: RatedItem[];
  pricingVersion: number | null;
  costMicro: number;
  payloadHash: string;
  metadata: Record<string, unknown>;
  // The reservation the source attributed the event to.
  reservationId: string | null;
  recordedAt: Date;
}

export interface CreditGrantState {
  id: string;
  organizationId: string;
  origin: GrantOrigin;
  // The catalog allocation it comes from (origin catalog).
  allocationId: string | null;
  reason: string | null;
  amountMicro: number;
  remainingMicro: number;
  grantedAt: Date;
  expiresAt: Date | null;
}

export interface LedgerEntryState {
  id: string;
  organizationId: string;
  kind: LedgerKind;
  // Signed micro-credits.
  amountMicro: number;
  grantId: string | null;
  usageEventId: string | null;
  createdAt: Date;
}

export type ReservationPolicy = (typeof RESERVATION_POLICIES)[number];
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export interface UsageSettingsState {
  unitName: string;
  reservationPolicy: ReservationPolicy;
  // ALLOW_DEBT: how far reservations may take the organization into debt.
  debtLimitMicro: number;
  reservationDefaultTtlSeconds: number;
  reservationMaxTtlSeconds: number;
  updatedAt: Date | null;
}

// An authorization to engage credits, not a ledger movement: it holds part of the reservable
// capacity until it is settled, released or expired. It owns no grant.
export interface CreditReservationState {
  id: string;
  organizationId: string;
  // The usage source of the API key that created it: only that source settles it.
  sourceKey: string;
  idempotencyKey: string;
  payloadHash: string;
  reference: string | null;
  amountMicro: number;
  // Cost of the usage events attributed to it (the truth of consumption).
  consumedMicro: number;
  status: ReservationStatus;
  expiresAt: Date;
  createdAt: Date;
  closedAt: Date | null;
}

// A credit allocation as the catalog records it.
export interface CreditAllocation {
  id: string;
  amount: number;
  periodStart: Date;
  periodEnd: Date | null;
  expiresAt: Date | null;
}

export interface Person {
  accountId: string;
  email: string;
  firstName: string;
  hasAccess: boolean;
}
