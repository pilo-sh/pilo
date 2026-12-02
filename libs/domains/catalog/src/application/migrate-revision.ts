import { ProductNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type {
  Clock,
  CommerceStore,
  MigrateRevisionInput,
  MigrationResult,
  ProductRepository,
  ProductRevisionRepository,
} from './catalog.types.js';

// Admin: moves existing customers of some revisions to another one, explicitly. Immediately
// (allocation differential, never extra credits) or at the end of each subscription's period.
// One-time purchases have no period: they move only with IMMEDIATE.
export class MigrateRevision {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: MigrateRevisionInput): Promise<MigrationResult> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const target = await this.revisions.findByNumber(product.id, input.toRevision);
    const sources = await Promise.all(
      input.fromRevisions.map((number) => this.revisions.findByNumber(product.id, number)),
    );
    if (!target || sources.some((revision) => revision === null)) {
      throw new RevisionNotFoundError();
    }
    const sourceIds = new Set(sources.map((revision) => revision!.id));
    sourceIds.delete(target.id);
    const result: MigrationResult = { subscriptions: 0, purchases: 0 };
    const now = this.clock();
    // One organization at a time, each under its own lock; changes inside an organization
    // share its transaction.
    // oxlint-disable no-await-in-loop
    for (const organizationId of await this.store.organizationsWithRevisions([...sourceIds])) {
      await this.store.forOrganization(organizationId, async (commerce) => {
        const reader = this.engine.reader(commerce);
        await this.engine.sync(commerce, reader, now);
        for (const subscription of await commerce.subscriptions()) {
          if (!subscription.isLive || !sourceIds.has(subscription.revisionId)) {
            continue;
          }
          const change = {
            productId: subscription.productId,
            revisionId: target.id,
            priceId: subscription.priceId,
            quantity: subscription.quantity,
          };
          if (input.effective === 'IMMEDIATE') {
            await this.engine.changeNow(commerce, reader, subscription, change, now);
          } else {
            subscription.scheduleChange(change, now);
            await commerce.saveSubscription(subscription);
          }
          result.subscriptions += 1;
        }
        if (input.effective !== 'IMMEDIATE') {
          return;
        }
        for (const purchase of await commerce.purchases()) {
          if (purchase.isActive && sourceIds.has(purchase.revisionId)) {
            await this.engine.movePurchase(commerce, reader, purchase, target.id, now);
            result.purchases += 1;
          }
        }
      });
    }
    return result;
  }
}
