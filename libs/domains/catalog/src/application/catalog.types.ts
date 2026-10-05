import type { CatalogSettings } from '../domain/catalog-settings.js';
import type {
  AllocationDefinition,
  AllocationState,
  AllocationToGrant,
  CancelTiming,
  ChangeTiming,
  EntitlementGrant,
  EntitlementType,
  EntitlementValue,
  OfferKind,
  Person,
  PriceInterval,
  PriceType,
} from '../domain/catalog.types.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import type { Price } from '../domain/price.js';
import type { Purchase } from '../domain/purchase.js';
import type { Subscription } from '../domain/subscription.js';

// Ports implemented by the infrastructure layer.

export interface OfferRepository {
  list(): Promise<Offer[]>;
  findByKey(key: string): Promise<Offer | null>;
  findById(id: string): Promise<Offer | null>;
  // 'key_taken' when another offer has the key.
  insert(offer: Offer, firstRevision: OfferRevision): Promise<'saved' | 'key_taken'>;
  save(offer: Offer): Promise<void>;
  // Whether a subscription or purchase ever referenced the offer (across organizations).
  isSold(offerId: string): Promise<boolean>;
  delete(offerId: string): Promise<void>;
}

export interface OfferRevisionRepository {
  findById(id: string): Promise<OfferRevision | null>;
  findByNumber(offerId: string, number: number): Promise<OfferRevision | null>;
  listForOffer(offerId: string): Promise<OfferRevision[]>;
  // Publishes a new revision and makes it the offer's current one atomically.
  publish(offer: Offer, revision: OfferRevision): Promise<void>;
  // Type of every entitlement key used in the catalog.
  entitlementTypes(): Promise<Map<string, EntitlementType>>;
}

export interface PriceRepository {
  findById(id: string): Promise<Price | null>;
  listForOffer(offerId: string): Promise<Price[]>;
  insert(price: Price): Promise<void>;
  save(price: Price): Promise<void>;
}

export interface CatalogSettingsRepository {
  get(): Promise<CatalogSettings>;
  save(settings: CatalogSettings): Promise<void>;
}

// What one organization owns, read and changed under a lock on the organization.
export interface OrganizationCommerce {
  subscriptions(): Promise<Subscription[]>;
  purchases(): Promise<Purchase[]>;
  allocations(owner: { subscriptionId?: string; purchaseId?: string }): Promise<AllocationState[]>;
  allAllocations(): Promise<AllocationState[]>;
  // 'plan_exists' when the organization already has a live plan.
  insertSubscription(subscription: Subscription): Promise<'saved' | 'plan_exists'>;
  saveSubscription(subscription: Subscription): Promise<void>;
  insertPurchase(purchase: Purchase): Promise<void>;
  savePurchase(purchase: Purchase): Promise<void>;
  // Idempotent: allocations whose key was already recorded are skipped.
  grant(
    owner: { organizationId: string; subscriptionId?: string; purchaseId?: string },
    allocations: AllocationToGrant[],
    now: Date,
  ): Promise<void>;
}

export interface CommerceStore {
  // Runs `work` under a lock on the organization's commerce: concurrent changes and lazy
  // renewals are serialized.
  forOrganization<T>(
    organizationId: string,
    work: (commerce: OrganizationCommerce) => Promise<T>,
  ): Promise<T>;
  // Cross-organization reads (admin): where a subscription or purchase lives.
  organizationOfSubscription(subscriptionId: string): Promise<string | null>;
  organizationOfPurchase(purchaseId: string): Promise<string | null>;
  // Organizations holding subscriptions or purchases of these revisions (revision migration).
  organizationsWithRevisions(revisionIds: string[]): Promise<string[]>;
}

export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

export interface OrganizationMembership {
  // null when the account is not a member.
  permissions: string[] | null;
}

// The organizations domain.
export interface OrganizationDirectory {
  // null when the organization does not exist or is deleted.
  membership(organizationId: string, accountId: string): Promise<OrganizationMembership | null>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface OfferInput {
  entitlements: EntitlementGrant[];
  allocations: AllocationDefinition[];
}

export interface CreateOfferInput extends OfferInput {
  key: string;
  kind: OfferKind;
  name: string;
}

export interface OfferView {
  offer: Offer;
  revisions: OfferRevision[];
  prices: Price[];
}

export interface AddPriceInput {
  offerKey: string;
  type: PriceType;
  amount: number;
  currency: string;
  interval?: PriceInterval | null;
  intervalCount?: number;
}

export interface MigrateRevisionInput {
  offerKey: string;
  toRevision: number;
  fromRevisions: number[];
  effective: ChangeTiming;
}

export interface MigrationResult {
  subscriptions: number;
  purchases: number;
}

export interface SubscribeInput {
  organizationId: string;
  offerKey: string;
  priceId: string;
  quantity?: number;
}

export interface ChangeSubscriptionInput {
  subscriptionId: string;
  offerKey?: string;
  priceId?: string;
  quantity?: number;
  effective?: ChangeTiming;
}

export interface CancelSubscriptionInput {
  subscriptionId: string;
  effective: CancelTiming;
}

export interface SubscriptionView {
  subscription: Subscription;
  offer: Offer;
  revision: OfferRevision;
  price: Price;
  pendingChange: { offer: Offer; revision: OfferRevision; price: Price } | null;
}

export interface PurchaseView {
  purchase: Purchase;
  offer: Offer;
  revision: OfferRevision;
  price: Price;
}

export interface OrganizationCatalogView {
  entitlements: Record<string, EntitlementValue>;
  plan: SubscriptionView | null;
  subscriptions: SubscriptionView[];
  purchases: PurchaseView[];
  // Allocations in force now (not expired, current period).
  allocations: AllocationState[];
}

export interface CatalogSettingsView {
  settings: CatalogSettings;
  // Key of the default plan's offer, when set.
  defaultPlanOfferKey: string | null;
}

export interface CatalogSettingsInput {
  defaultPlan?: { offerKey: string; priceId: string } | null;
  upgradeTiming?: ChangeTiming;
  downgradeTiming?: ChangeTiming;
}
