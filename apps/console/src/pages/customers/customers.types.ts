// The customers section's API shapes (apps/api/openapi.json, /v1/admin/accounts and
// /v1/admin/organizations/*) and the forms of its sheets.

import type { LucideIcon } from 'lucide-react';
import type { useOrganizationLogo } from './OrganizationLogo';

export type AccountAccess = 'GRANTED' | 'WAITLIST';

// The accounts list's chips: every account, one access level, or the suspended ones.
export type AccessFilter = 'ALL' | AccountAccess | 'SUSPENDED';

// What an account action the console confirms first does: sign out everywhere, suspend, reinstate.
export type AccountActionKind = 'signOut' | 'suspend' | 'reinstate' | 'delete' | 'removeAvatar';

// An account action waiting for its confirmation.
export interface PendingAccountAction {
  kind: AccountActionKind;
  account: CustomerAccount;
}

// An application user (GET /v1/admin/accounts), newest first.
export interface CustomerAccount {
  id: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  // Its photo (ADR-027): an https address (the application's, Google's, GitHub's) or, for one it
  // uploaded, a path of this API (same origin as the console). Null: its initials show.
  avatarUrl: string | null;
  locale: string;
  access: AccountAccess;
  createdAt: string;
  // When the address became verified; null before, or if unknown.
  emailVerifiedAt: string | null;
  lastSignedInAt: string | null;
  // 'password' and/or OAuth provider ids ('google').
  signInMethods: string[];
  // Suspended by an admin: every sign-in refused until reinstated. Null when not.
  suspendedAt: string | null;
}

// One organization an account belongs to (GET /v1/admin/accounts/{id}/organizations), oldest
// membership first.
export interface AccountMembership {
  organization: { id: string; kind: OrganizationKind; name: string | null; logoUrl: string | null };
  role: { id: string; name: string };
  joinedAt: string;
}

export type OrganizationKind = 'PERSONAL' | 'TEAM';

// SUBSCRIBED: a paid subscription in good standing. AT_RISK: a paid subscription past due or ending
// at its period end. FREE: no paid subscription.
export type CommerceStatus = 'SUBSCRIBED' | 'AT_RISK' | 'FREE';

// The list's status chips: every organization, or one commercial status.
export type CommerceFilter = 'ALL' | CommerceStatus;

// The organizations list's order (#532): newest first, or the highest amounts in one currency (MRR
// now, or revenue collected since the start), one page of them.
export type OrganizationSort = 'created' | 'mrr' | 'revenue';

// What the organizations list shows, and what its CSV export holds.
export interface OrganizationListQuery {
  q: string;
  filter: CommerceFilter;
  sort: OrganizationSort;
  // Required by the money sorts; ignored by the newest-first order.
  currency: string;
}

// An amount per currency, in its minor unit.
export interface MoneyAmount {
  currency: string;
  amount: number;
}

// An organization's commercial state as the list gives it.
export interface OrganizationCommerceSummary {
  status: CommerceStatus;
  // The product of the catalog's primary group, from a live subscription or an active purchase.
  primaryProduct: { key: string; name: string } | null;
  // Monthly recurring revenue now, per currency; empty when none.
  mrr: MoneyAmount[];
}

// An organization of the instance (GET /v1/admin/organizations).
export interface CustomerOrganization {
  id: string;
  kind: OrganizationKind;
  // Null for a personal organization: it is titled by its owner.
  name: string | null;
  owner: { accountId: string; email: string } | null;
  // Its logo (ADR-026): an address of the application, or a path of this API for an uploaded image
  // (same origin as the console, so an <img> takes it as is). Null: none, its initials show.
  logoUrl: string | null;
  memberCount: number;
  createdAt: string;
  commerce: OrganizationCommerceSummary;
}

// One organization read by its id: the list's fields, its members per role (only roles someone
// holds, built-in first) and what it paid since the start, per currency.
export interface OrganizationDetail extends CustomerOrganization {
  membersByRole: { roleId: string; name: string; count: number }[];
  revenue: { currency: string; amount: number; payments: number }[];
}

// One key figure of an organization: its label, value and the line under it.
export interface OrganizationFact {
  id: string;
  label: string;
  value: string;
  caption?: string;
}

// What the lists of sales say of an organization, and what titles it anywhere.
export interface OrganizationRef {
  name: string | null;
  ownerEmail: string | null;
  // Its logo (ADR-026), where the API gives it (the sales lists, #487); else its initials.
  logoUrl?: string | null;
}

export interface Page<Item> {
  items: Item[];
  pageInfo: { nextCursor: string | null };
}

export type ProductKind = 'plan' | 'add_on' | 'service';

export interface ProductRef {
  key: string;
  name: string;
  kind: ProductKind;
}

export interface CatalogPrice {
  id: string;
  // Null: the default market.
  market: string | null;
  type: 'recurring' | 'one_time';
  // In the currency's minor unit.
  amount: number;
  currency: string;
  interval: 'month' | 'year' | null;
  intervalCount: number;
  active: boolean;
  createdAt: string;
}

export type Management = 'AUTONOMOUS' | 'BILLING';

export interface PendingChange {
  product: ProductRef;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  effectiveAt: string;
}

export interface CustomerSubscription {
  id: string;
  organizationId: string;
  product: ProductRef;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  status: 'active' | 'canceled' | 'ended';
  management: Management;
  startedAt: string;
  currentPeriod: { start: string; end: string };
  pendingChange: PendingChange | null;
  canceledAt: string | null;
  cancellation: SubscriptionCancellation | null;
  endsAt: string | null;
  // What it brings each month (BILLING and not ended), else null.
  mrr: { currency: string; amount: number } | null;
  // The payment provider of a BILLING subscription ('stripe'), else null.
  provider: string | null;
  // When its free trial ends, null without one; the status stays active during it.
  trialEndsAt: string | null;
  discount: SubscriptionDiscount | null;
}

// The discount a subscription carries (ADR-017): its value, the code typed at checkout, and when
// it ends (null: forever). `active`: it applies to the current period.
export interface SubscriptionDiscount {
  discountId: string;
  promotionCode: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  endsAt: string | null;
  active: boolean;
}

export type PurchaseStatus = 'completed' | 'refunded';

export interface CustomerPurchase {
  id: string;
  organizationId: string;
  product: ProductRef;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  status: PurchaseStatus;
  purchasedAt: string;
  refundedAt: string | null;
  // BILLING: paid at the provider, refunded there. AUTONOMOUS: recorded in the console.
  management: Management;
}

export type AllocationReason = 'start' | 'renewal' | 'transition' | 'purchase';

export interface Allocation {
  id: string;
  unit: string;
  amount: number;
  reason: AllocationReason;
  periodStart: string;
  periodEnd: string | null;
  expiresAt: string | null;
  subscriptionId: string | null;
  purchaseId: string | null;
}

export type EntitlementValue = boolean | number | 'unlimited';

export interface PrimaryProduct {
  key: string;
  name: string;
  revision: number;
  origin: 'subscription' | 'purchase';
}

// GET /v1/admin/organizations/{id}/commerce.
export interface OrganizationCommerce {
  entitlements: Record<string, EntitlementValue>;
  primaryProduct: PrimaryProduct | null;
  subscriptions: CustomerSubscription[];
  purchases: CustomerPurchase[];
  allocations: Allocation[];
}

// GET /v1/admin/organizations/{id}/credits.
export interface OrganizationCredits {
  unitName: string;
  // The next date grants still holding credits expire, and how many they hold then.
  nextExpiry: { at: string; amount: number } | null;
  available: number;
  reserved: number;
  debt: number;
  period: { start: string; end: string } | null;
  allowance: number;
  used: number;
  included: {
    meter: string;
    amount: number;
    used: number;
    remaining: number;
    periodStart: string;
    periodEnd: string;
  }[];
}

export type LedgerKind = 'grant' | 'consumption' | 'expiry' | 'adjustment';

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  credits: number;
  grantId: string | null;
  usageEventId: string | null;
  createdAt: string;
}

export interface CreditGrantInput {
  credits: number;
  reason: string;
  expiresAt: string | null;
}

// The catalog as the commerce sheet reads it (GET /v1/admin/catalog/products, groups, markets).
export interface CatalogProduct {
  id: string;
  key: string;
  name: string;
  kind: ProductKind;
  group: string | null;
  active: boolean;
  currentRevision: number;
  prices: CatalogPrice[];
}

export interface CatalogGroup {
  key: string;
  name: string;
  selection: 'SINGLE' | 'MULTIPLE';
}

export interface CatalogMarket {
  key: string;
  name: string;
  currency: string;
  active: boolean;
}

export type CommerceSheetMode = 'subscribe' | 'purchase' | 'change';
export type CancelTiming = 'END_OF_PERIOD' | 'IMMEDIATE';

// Why a subscription was canceled (#533), as the API lists the reasons.
export type CancellationReason =
  | 'TOO_EXPENSIVE'
  | 'MISSING_FEATURES'
  | 'SWITCHED_SERVICE'
  | 'UNUSED'
  | 'CUSTOMER_SERVICE'
  | 'LOW_QUALITY'
  | 'TOO_COMPLEX'
  | 'OTHER';

// What a cancellation said, when it said anything; cleared once the subscription is resumed.
export interface SubscriptionCancellation {
  reason: CancellationReason | null;
  comment: string | null;
}

// A cancellation asked in the console: when, and optionally why.
export interface CancelInput {
  id: string;
  effective: CancelTiming;
  reason?: CancellationReason;
  comment?: string;
}
export type ChangeTiming = 'IMMEDIATE' | 'NEXT_PERIOD';

export interface CommerceSaleInput {
  productKey: string;
  priceId: string;
  quantity?: number;
}

export interface SubscriptionChangeInput extends CommerceSaleInput {
  effective?: ChangeTiming;
}

// The sheet's open state: which form, and the subscription a change is about.
export interface CommerceSheetState {
  mode: CommerceSheetMode;
  subscription?: CustomerSubscription;
}

// The subscription or purchase already holding the single-product group of the chosen product.
export interface GroupHolder {
  group: string;
  holder: string;
  subscription: CustomerSubscription | undefined;
}

export type SubscriptionStateKey = 'active' | 'ends' | 'ended';

// One action of a row's « … » menu.
export interface RowAction {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
}

// What happened to an organization (GET …/organizations/{id}/activity, ADR-021), newest first.
// The data holds ids only, as the webhook event of the same type for sales; names are resolved
// through the catalog.
export interface OrganizationActivity {
  id: string;
  category: string;
  type: string;
  occurredAt: string;
  data: Record<string, unknown>;
}
// The categories the activity list filters on; ALL reads every one.
export type ActivityCategory = 'sales' | 'members' | 'credits' | 'projects';
export type ActivityFilter = 'ALL' | ActivityCategory;
// An activity's detail cell: a main line and a caption under it.
export interface ActivityLines {
  title: string;
  caption: string | undefined;
}
// What resolves an activity's ids: the catalog's products, the roles, the current members'
// emails by account, the projects' names, the credits' unit.
export interface ActivityNames {
  products: readonly CatalogProduct[];
  roles: ReadonlyMap<string, string>;
  members: ReadonlyMap<string, string>;
  projects: ReadonlyMap<string, string>;
  ownerId: string | undefined;
  unit: string | undefined;
}

// A current member of an organization (GET …/organizations/{id}/members); email is null when the
// account is gone.
export interface OrganizationMember {
  membershipId: string;
  accountId: string;
  email: string | null;
  roleId: string;
  joinedAt: string;
}

// What an admin does to a member, once asked (#531): change their role, make them the owner,
// or remove them.
export interface MemberAction {
  kind: 'role' | 'owner' | 'remove';
  member: OrganizationMember;
}

// The product, price and quantity an activity names, resolved; undefined when it names none.
export interface ActivityPlan {
  product: string;
  price: string | undefined;
  quantity: number;
}

// A project of an organization, not deleted (GET …/organizations/{id}/projects).
export interface OrganizationProject {
  id: string;
  name: string;
  createdAt: string;
}

// What another page hands the accounts page when it navigates there: the account to open.
export interface AccountsLocationState {
  account?: CustomerAccount;
  // The email the list opens searched on (a member of an organization).
  search?: string;
}

// The actions on an account and their state (useAccountActions), handed to its dialogs.
export type AccountActions = ReturnType<typeof import('./useAccountActions').useAccountActions>;

// The logo control of an organization's page: its upload, its removal, a file refused before
// sending (a message key).
export type OrganizationLogoControl = ReturnType<typeof useOrganizationLogo>;

// A span of an organization's usage (#534): its current credit period, or the last days without one.
export interface UsageSpan {
  from: string;
  to: string;
  // True when the organization has no credit period and the span is the last days.
  fallback: boolean;
}

// GET /v1/admin/organizations/{id}/usage?groupBy=meter: one meter's total over the span.
export interface UsageTotal {
  key: string;
  quantity: number;
  credits: number;
  lines: number;
}

// GET /v1/admin/organizations/{id}/usage-events: one event as its source sent it, priced.
export interface OrganizationUsageEvent {
  id: string;
  source: string;
  eventId: string;
  projectId: string | null;
  occurredAt: string;
  recordedAt: string;
  pricingVersion: number | null;
  credits: number;
  items: {
    meter: string;
    quantity: number;
    dimensions: Record<string, string>;
    rate: number | null;
    credits: number;
  }[];
  metadata: Record<string, unknown>;
}
