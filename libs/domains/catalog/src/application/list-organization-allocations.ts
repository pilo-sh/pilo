import type { AllocationState } from '../domain/catalog.types.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { Clock, CommerceStore } from './catalog.types.js';

// Every allocation an organization received, after lazy renewal and default products: the usage
// domain imports the credits ones and computes included meter quantities (ADR-008 §10).
export class ListOrganizationAllocations {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: { organizationId: string }): Promise<AllocationState[]> {
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      await this.engine.sync(commerce, reader, now);
      await this.engine.ensureDefaultProducts(commerce, reader, input.organizationId, now);
      return commerce.allAllocations();
    });
  }
}
