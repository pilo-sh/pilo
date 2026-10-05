import type {
  ALLOCATION_CADENCES,
  ALLOCATION_EXPIRATIONS,
  ALLOCATION_REASONS,
  CANCEL_TIMINGS,
  CHANGE_TIMINGS,
  ENTITLEMENT_MODES,
  ENTITLEMENT_TYPES,
  OFFER_KINDS,
  PRICE_INTERVALS,
  PRICE_TYPES,
  PURCHASE_STATUSES,
  SUBSCRIPTION_STATUSES,
  UNLIMITED,
} from './catalog.constants.js';

export type OfferKind = (typeof OFFER_KINDS)[number];
export type PriceType = (typeof PRICE_TYPES)[number];
export type PriceInterval = (typeof PRICE_INTERVALS)[number];
export type EntitlementType = (typeof ENTITLEMENT_TYPES)[number];
export type EntitlementMode = (typeof ENTITLEMENT_MODES)[number];
export type AllocationCadence = (typeof ALLOCATION_CADENCES)[number];
export type AllocationExpiration = (typeof ALLOCATION_EXPIRATIONS)[number];
export type AllocationReason = (typeof ALLOCATION_REASONS)[number];
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export type ChangeTiming = (typeof CHANGE_TIMINGS)[number];
export type CancelTiming = (typeof CANCEL_TIMINGS)[number];
export type Unlimited = typeof UNLIMITED;

export type EntitlementValue = boolean | number | Unlimited;

export interface EntitlementGrant {
  key: string;
  type: EntitlementType;
  mode: EntitlementMode;
  value: EntitlementValue;
}

export interface AllocationDefinition {
  // `credits` or `meter:<meter key>`.
  unit: string;
  amount: number;
  cadence: AllocationCadence;
  // Credits only; meter allocations are included quantities and do not expire.
  expiration: AllocationExpiration | null;
  expirationDays: number | null;
}

export interface OfferState {
  id: string;
  key: string;
  name: string;
  kind: OfferKind;
  currentRevision: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OfferRevisionState {
  id: string;
  offerId: string;
  number: number;
  entitlements: EntitlementGrant[];
  allocations: AllocationDefinition[];
  createdAt: Date;
}

export interface PriceState {
  id: string;
  offerId: string;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PendingChange {
  offerId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  effectiveAt: Date;
}

export interface SubscriptionState {
  id: string;
  organizationId: string;
  offerId: string;
  offerKind: OfferKind;
  revisionId: string;
  priceId: string;
  quantity: number;
  status: SubscriptionStatus;
  startedAt: Date;
  // Billing periods are counted from this instant (reset when the price interval changes).
  billingAnchor: Date;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  // Allocation periods starting before this instant have been granted.
  allocatedUntil: Date;
  pendingChange: PendingChange | null;
  canceledAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PurchaseState {
  id: string;
  organizationId: string;
  offerId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  status: PurchaseStatus;
  purchasedAt: Date;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AllocationState {
  id: string;
  organizationId: string;
  subscriptionId: string | null;
  purchaseId: string | null;
  unit: string;
  amount: number;
  reason: AllocationReason;
  periodStart: Date;
  // null for one-time allocations.
  periodEnd: Date | null;
  expiresAt: Date | null;
  // Makes renewals idempotent.
  idempotencyKey: string | null;
  createdAt: Date;
}

export interface CatalogSettingsState {
  defaultPlan: { offerId: string; priceId: string } | null;
  upgradeTiming: ChangeTiming;
  downgradeTiming: ChangeTiming;
  updatedAt: Date | null;
}

export interface Period {
  start: Date;
  end: Date;
}

// The person a caller acts for, resolved from the session by the identity domain.
export interface Person {
  accountId: string;
  email: string;
  firstName: string;
  hasAccess: boolean;
}

// What an allocation must grant, before it is recorded.
export interface AllocationToGrant {
  unit: string;
  amount: number;
  reason: AllocationReason;
  periodStart: Date;
  periodEnd: Date | null;
  expiresAt: Date | null;
  idempotencyKey: string | null;
}

export interface BillingCadence {
  interval: PriceInterval;
  intervalCount: number;
}
