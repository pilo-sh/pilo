import type {
  ALLOCATION_CADENCES,
  ALLOCATION_EXPIRATIONS,
  ALLOCATION_REASONS,
  CANCEL_TIMINGS,
  CANCELLATION_REASONS,
  CATALOG_EVENT_TYPES,
  CHANGE_TIMINGS,
  ENTITLEMENT_MODES,
  ENTITLEMENT_TYPES,
  GROUP_SELECTIONS,
  PRODUCT_KINDS,
  PRODUCT_VISIBILITIES,
  PRICE_INTERVALS,
  PRICE_TYPES,
  PURCHASE_STATUSES,
  SALES_SUBSCRIPTION_STATUSES,
  SUBSCRIPTION_MANAGEMENTS,
  SUBSCRIPTION_STATUSES,
  UNLIMITED,
} from './catalog.constants.js';

export type ProductKind = (typeof PRODUCT_KINDS)[number];
export type ProductVisibility = (typeof PRODUCT_VISIBILITIES)[number];
export type GroupSelection = (typeof GROUP_SELECTIONS)[number];
export type PriceType = (typeof PRICE_TYPES)[number];
export type PriceInterval = (typeof PRICE_INTERVALS)[number];
export type EntitlementType = (typeof ENTITLEMENT_TYPES)[number];
export type EntitlementMode = (typeof ENTITLEMENT_MODES)[number];
export type AllocationCadence = (typeof ALLOCATION_CADENCES)[number];
export type AllocationExpiration = (typeof ALLOCATION_EXPIRATIONS)[number];
export type AllocationReason = (typeof ALLOCATION_REASONS)[number];
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export type SubscriptionManagement = (typeof SUBSCRIPTION_MANAGEMENTS)[number];
export type SalesSubscriptionStatus = (typeof SALES_SUBSCRIPTION_STATUSES)[number];
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export type ChangeTiming = (typeof CHANGE_TIMINGS)[number];
export type CancelTiming = (typeof CANCEL_TIMINGS)[number];
export type CancellationReason = (typeof CANCELLATION_REASONS)[number];

// Why it was canceled (#533): both optional.
export interface Cancellation {
  reason: CancellationReason | null;
  comment: string | null;
}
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

export interface ProductState {
  id: string;
  key: string;
  // Internal name, for the admin; customers see translations.
  name: string;
  kind: ProductKind;
  groupId: string | null;
  currentRevision: number;
  active: boolean;
  // The SaaS's own data, returned as is (#239).
  metadata: Metadata;
  visibility: ProductVisibility;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductRevisionState {
  id: string;
  productId: string;
  number: number;
  entitlements: EntitlementGrant[];
  allocations: AllocationDefinition[];
  createdAt: Date;
}

export interface PriceState {
  id: string;
  productId: string;
  // null: the default price, used where no market-specific price exists.
  marketId: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  // Days of free trial before the first paid period; null: none (recurring prices only).
  trialDays: number | null;
  active: boolean;
  metadata: Metadata;
  createdAt: Date;
  updatedAt: Date;
}

export interface PendingChange {
  productId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  effectiveAt: Date;
}

export interface SubscriptionState {
  id: string;
  organizationId: string;
  productId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  status: SubscriptionStatus;
  management: SubscriptionManagement;
  // Billing's subscription id for a BILLING subscription: started once per reference.
  reference: string | null;
  startedAt: Date;
  // Billing periods are counted from this instant (reset when the price interval changes).
  billingAnchor: Date;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  // Allocation periods starting before this instant have been granted.
  allocatedUntil: Date;
  pendingChange: PendingChange | null;
  canceledAt: Date | null;
  // Why, when it was said (#533); cleared on a resume.
  cancellationReason: CancellationReason | null;
  cancellationComment: string | null;
  endsAt: Date | null;
  // The end of the free trial a BILLING subscription started with (#240): its first period.
  trialEndsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PurchaseState {
  id: string;
  organizationId: string;
  productId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  status: PurchaseStatus;
  purchasedAt: Date;
  refundedAt: Date | null;
  // Set by the domain that sold it (billing): a purchase is recorded once per reference.
  reference: string | null;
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
  // The group whose active product is shown as the organization's primary product.
  primaryGroupId: string | null;
  defaultLocale: string;
  // Empty: any well-formed locale is accepted.
  supportedLocales: string[];
  upgradeTiming: ChangeTiming;
  downgradeTiming: ChangeTiming;
  updatedAt: Date | null;
}

export interface ProductGroupState {
  id: string;
  key: string;
  name: string;
  selection: GroupSelection;
  // SINGLE groups only: given to organizations with nothing active in the group.
  defaultProductId: string | null;
  defaultPriceId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketState {
  id: string;
  key: string;
  name: string;
  countries: string[];
  currency: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Editorial and editable: contractual history, when needed, is snapshotted by the domain
// that needs it (billing), never rebuilt from translations.
export interface ProductTranslationState {
  revisionId: string;
  locale: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  highlights: string[];
  updatedAt: Date;
}

export interface TranslationContent {
  name: string;
  shortDescription: string | null;
  description: string | null;
  highlights: string[];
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

export type CatalogEventType = (typeof CATALOG_EVENT_TYPES)[number];

// An event for the outbox: ids and the few routing fields, never personal data (ADR-018 § 2).
export interface CatalogEvent {
  type: CatalogEventType;
  data: Record<string, unknown>;
  occurredAt: Date;
}

// String keys and values only; limits in catalog.constants (#239).
export type Metadata = Record<string, string>;

// What the catalog refuses of a price, on which field.
export interface PriceRefusal {
  field: 'amount' | 'currency' | 'interval' | 'intervalCount';
  message: string;
}
