import type { AllocationDefinition, EntitlementGrant } from '../domain/catalog.types.js';
import { ProductNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import type { ProductRevision } from '../domain/product-revision.js';
import { MIGRATION_PREVIEW_MAX_MOVES } from './catalog.constants.js';
import type {
  Clock,
  CommerceStore,
  CustomerDirectory,
  MigrateRevisionInput,
  MigrationPreview,
  ProductRepository,
  ProductRevisionRepository,
  RevisionDifference,
} from './catalog.types.js';

// Admin: a revision migration as MigrateRevision would run it now, written nowhere (#218). Who
// moves (the same subscriptions and purchases, the same timing), from which revision, and what
// changes for them: the entitlements and allocations that differ from the target revision.
export class PreviewRevisionMigration {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly store: CommerceStore,
    private readonly customers: CustomerDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: MigrateRevisionInput): Promise<MigrationPreview> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const target = await this.revisions.findByNumber(product.id, input.toRevision);
    const found = await Promise.all(
      input.fromRevisions.map((number) => this.revisions.findByNumber(product.id, number)),
    );
    if (!target || found.some((revision) => revision === null)) {
      throw new RevisionNotFoundError();
    }
    const sources = new Map(
      found
        .filter((revision): revision is ProductRevision => revision !== null)
        .filter((revision) => revision.id !== target.id)
        .map((revision) => [revision.id, revision]),
    );
    const now = this.clock();
    const held = await this.store.holdingsOfRevisions([...sources.keys()]);
    // As MigrateRevision: live subscriptions (one past its end is about to be recorded ended),
    // and purchases only when the move is immediate.
    const subscriptions = held.subscriptions.filter(
      (subscription) =>
        subscription.isLive &&
        sources.has(subscription.revisionId) &&
        (subscription.endsAt === null || subscription.endsAt > now),
    );
    const purchases =
      input.effective === 'IMMEDIATE'
        ? held.purchases.filter((purchase) => sources.has(purchase.revisionId))
        : [];
    const moves = [
      ...subscriptions.map((subscription) => ({
        kind: 'subscription' as const,
        id: subscription.id,
        organizationId: subscription.organizationId,
        revisionId: subscription.revisionId,
        priceId: subscription.priceId,
        quantity: subscription.quantity,
        effectiveAt: input.effective === 'IMMEDIATE' ? now : subscription.currentPeriodEnd,
        replaces: subscription.pendingChange,
      })),
      ...purchases.map((purchase) => ({
        kind: 'purchase' as const,
        id: purchase.id,
        organizationId: purchase.organizationId,
        revisionId: purchase.revisionId,
        priceId: purchase.priceId,
        quantity: purchase.quantity,
        effectiveAt: now,
        replaces: null,
      })),
    ];
    const shown = moves.slice(0, MIGRATION_PREVIEW_MAX_MOVES);
    const labels = new Map(
      (await this.customers.labels([...new Set(shown.map((move) => move.organizationId))])).map(
        (label) => [label.id, label],
      ),
    );
    return {
      toRevision: target.number,
      effective: input.effective,
      subscriptions: subscriptions.length,
      purchases: purchases.length,
      differences: [...sources.values()]
        .toSorted((a, b) => a.number - b.number)
        .map((source) => revisionDifference(source, target)),
      moves: shown.map(({ organizationId, revisionId, ...move }) => ({
        ...move,
        organization: labels.get(organizationId) ?? {
          id: organizationId,
          name: null,
          ownerEmail: null,
          logoUrl: null,
        },
        fromRevision: sources.get(revisionId)!.number,
      })),
      truncated: moves.length > shown.length,
    };
  }
}

// The entitlements and allocations that differ between two revisions, by key and by unit and
// cadence (each appears once per revision).
export function revisionDifference(from: ProductRevision, to: ProductRevision): RevisionDifference {
  const before = grantsOf(from);
  const after = grantsOf(to);
  const given = allocationsOf(from);
  const giving = allocationsOf(to);
  return {
    fromRevision: from.number,
    entitlements: [...new Set([...before.keys(), ...after.keys()])]
      .filter((key) => !sameGrant(before.get(key), after.get(key)))
      .map((key) => ({ key, from: before.get(key) ?? null, to: after.get(key) ?? null })),
    allocations: [...new Set([...given.keys(), ...giving.keys()])]
      .filter((key) => !sameAllocation(given.get(key), giving.get(key)))
      .map((key) => {
        const one = (given.get(key) ?? giving.get(key))!;
        return {
          unit: one.unit,
          cadence: one.cadence,
          from: given.get(key) ?? null,
          to: giving.get(key) ?? null,
        };
      }),
  };
}

function grantsOf(revision: ProductRevision): Map<string, EntitlementGrant> {
  return new Map(revision.entitlements.map((grant) => [grant.key, grant]));
}

function allocationsOf(revision: ProductRevision): Map<string, AllocationDefinition> {
  return new Map(
    revision.allocations.map((allocation) => [
      `${allocation.unit}:${allocation.cadence}`,
      allocation,
    ]),
  );
}

function sameGrant(a: EntitlementGrant | undefined, b: EntitlementGrant | undefined): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.type === b.type &&
    a.mode === b.mode &&
    a.value === b.value
  );
}

function sameAllocation(
  a: AllocationDefinition | undefined,
  b: AllocationDefinition | undefined,
): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.amount === b.amount &&
    a.expiration === b.expiration &&
    a.expirationDays === b.expirationDays
  );
}
