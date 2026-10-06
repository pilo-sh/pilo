import {
  CatalogInvalidError,
  SubscriptionBillingManagedError,
  SubscriptionNotFoundError,
} from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import { sellableOffer } from './sellable-offer.js';
import type {
  ChangeSubscriptionInput,
  Clock,
  CommerceStore,
  SubscriptionView,
} from './catalog.types.js';

// Admin: changes the offer (within its SINGLE group), price or quantity of a subscription,
// now (allocation differential) or at the end of the period, following the instance's
// policies by default.
export class ChangeSubscription {
  constructor(
    private readonly deps: {
      store: CommerceStore;
      engine: CommerceEngine;
      clock?: Clock;
    },
  ) {}

  async execute(input: ChangeSubscriptionInput): Promise<SubscriptionView> {
    const organizationId = await this.deps.store.organizationOfSubscription(input.subscriptionId);
    if (!organizationId) {
      throw new SubscriptionNotFoundError();
    }
    const now = this.deps.clock?.() ?? new Date();
    return this.deps.store.forOrganization(organizationId, async (commerce) => {
      const reader = this.deps.engine.reader(commerce);
      await this.deps.engine.sync(commerce, reader, now);
      const subscription = (await commerce.subscriptions()).find(
        (candidate) => candidate.id === input.subscriptionId && candidate.isLive,
      );
      if (!subscription) {
        throw new SubscriptionNotFoundError();
      }
      // Plan changes of paid subscriptions go through the provider first (D4).
      if (subscription.isBillingManaged) {
        throw new SubscriptionBillingManagedError();
      }
      const currentOffer = await reader.offer(subscription.offerId);
      const offerKey = input.offerKey ?? currentOffer.key;
      const offerChanges = offerKey !== currentOffer.key;
      const target = offerChanges
        ? await sellableOffer(commerce.lookups, {
            offerKey,
            priceId: input.priceId ?? '',
            priceType: 'recurring',
          })
        : null;
      if (target) {
        const group = currentOffer.groupId ? await reader.group(currentOffer.groupId) : null;
        if (!group?.isExclusive || target.offer.groupId !== group.id) {
          throw new CatalogInvalidError(
            'An offer changes for another offer of the same SINGLE group',
          );
        }
      }
      const revision = target?.revision ?? (await reader.revision(subscription.revisionId));
      const price =
        target?.price ??
        (input.priceId === undefined || input.priceId === subscription.priceId
          ? await reader.price(subscription.priceId)
          : (
              await sellableOffer(commerce.lookups, {
                offerKey,
                priceId: input.priceId,
                priceType: 'recurring',
              })
            ).price);
      const change = {
        offerId: revision.offerId,
        revisionId: revision.id,
        priceId: price.id,
        quantity: input.quantity ?? subscription.quantity,
      };
      const isUpgrade = await this.deps.engine.isUpgrade(reader, subscription, {
        revision,
        price,
        quantity: change.quantity,
      });
      const timing =
        input.effective ?? (await commerce.lookups.settings.get()).timingFor(isUpgrade);
      if (timing === 'IMMEDIATE') {
        await this.deps.engine.changeNow(commerce, reader, subscription, change, now);
      } else {
        subscription.scheduleChange(change, now);
        await commerce.saveSubscription(subscription);
      }
      return this.deps.engine.subscriptionView(reader, subscription);
    });
  }
}
