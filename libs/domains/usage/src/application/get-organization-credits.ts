import type { CreditsEngine } from './credits-engine.js';
import type { OrganizationAccess } from './organization-access.js';
import type { Clock, CreditsStore, CreditsView } from './usage.types.js';

// An organization's credits now: available, debt, current allowance and use, included meter
// quantities. Admin, or any member through GetMyCredits.
export class GetOrganizationCredits {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly store: CreditsStore,
    private readonly engine: CreditsEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { organizationId: string }): Promise<CreditsView> {
    await this.access.assertExists(input.organizationId);
    const now = this.clock();
    const prepared = await this.engine.prepare(input.organizationId);
    return this.store.forOrganization(input.organizationId, async (credits) => {
      const account = await this.engine.sync(
        credits,
        input.organizationId,
        prepared.allocations.credits,
        now,
      );
      return this.engine.view(credits, account, prepared, now);
    });
  }
}
