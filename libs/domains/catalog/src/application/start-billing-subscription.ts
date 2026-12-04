import { generateId } from '@pilo/ids';
import { oneTimeAllocations } from '../domain/allocations.js';
import { SUBSCRIPTION_ID_PREFIX } from '../domain/catalog.constants.js';
import { CatalogInvalidError } from '../domain/errors.js';
import { Subscription } from '../domain/subscription.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { Clock, CommerceStore, StartBillingSubscriptionInput } from './catalog.types.js';

// A subscription billing confirmed paid (docs/BILLING.md § 5.2): at the revision of the sale's
// snapshot, for the provider's period, managed by billing from then on. It replaces the group's
// free default product. Started once per reference: a retry converges to the same subscription.
export class StartBillingSubscription {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: StartBillingSubscriptionInput): Promise<{ subscriptionId: string }> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const started = (await commerce.subscriptions()).find(
        (subscription) => subscription.reference === input.reference,
      );
      if (started) {
        return { subscriptionId: started.id };
      }
      const reader = this.engine.reader(commerce);
      const revision = await reader.revision(input.revisionId);
      const price = await reader.price(input.priceId);
      if (price.productId !== revision.productId || price.type !== 'recurring') {
        throw new CatalogInvalidError("A recurring price of the revision's product is required");
      }
      const product = await reader.product(revision.productId);
      await this.engine.sync(commerce, reader, now);
      const replaced = await this.engine.replaceableDefault(commerce, reader, product);
      if (replaced) {
        replaced.cancel('IMMEDIATE', now);
        await commerce.saveSubscription(replaced);
      }
      await this.engine.assertGroupAvailable(commerce, reader, product);
      const subscription = Subscription.startForBilling({
        id: generateId(SUBSCRIPTION_ID_PREFIX),
        organizationId: input.organizationId,
        productId: product.id,
        revisionId: revision.id,
        priceId: price.id,
        quantity: input.quantity,
        reference: input.reference,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        trialEndsAt: input.trialEndsAt ?? null,
        now,
      });
      await commerce.insertSubscription(subscription);
      await commerce.grant(
        { organizationId: input.organizationId, subscriptionId: subscription.id },
        oneTimeAllocations({
          ownerId: subscription.id,
          definitions: revision.allocations,
          quantity: subscription.quantity,
          at: input.periodStart,
          reason: 'start',
        }),
        now,
      );
      await this.engine.syncOne(commerce, reader, subscription, now);
      return { subscriptionId: subscription.id };
    });
  }
}
