import type { CommerceEngine } from './commerce-engine.js';
import { SUBSCRIPTION_SWEEP_BATCH } from './catalog.constants.js';
import type { Clock, CommerceStore, DueSubscriptionsSweep } from './catalog.types.js';

// Worker: brings organizations with an overdue autonomous subscription up to date as a read would
// (renewal, scheduled change, end, then the group's default product), so their events leave on
// time. One organization at a time under its own lock; a failure does not stop the others, and
// the next sweep retries it.
export class RenewDueSubscriptions {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(): Promise<DueSubscriptionsSweep> {
    const now = this.clock();
    const result: DueSubscriptionsSweep = { synced: 0, failed: [] };
    const due = await this.store.organizationsWithDueSubscriptions(now, SUBSCRIPTION_SWEEP_BATCH);
    for (const organizationId of due) {
      try {
        // oxlint-disable-next-line no-await-in-loop
        await this.store.forOrganization(organizationId, async (commerce) => {
          const reader = this.engine.reader(commerce);
          await this.engine.sync(commerce, reader, now);
          await this.engine.ensureDefaultProducts(commerce, reader, organizationId, now);
        });
        result.synced += 1;
      } catch (error) {
        result.failed.push({ organizationId, error });
      }
    }
    return result;
  }
}
