import { OrganizationNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type {
  Clock,
  CommerceStore,
  OrganizationCatalogView,
  OrganizationDirectory,
} from './catalog.types.js';

// Admin: an organization's entitlements, subscriptions, purchases and current allocations.
export class DescribeOrganizationCommerce {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly organizations: OrganizationDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { organizationId: string }): Promise<OrganizationCatalogView> {
    if (!(await this.organizations.membership(input.organizationId, ''))) {
      throw new OrganizationNotFoundError();
    }
    return this.store.forOrganization(input.organizationId, (commerce) =>
      this.engine.describe(
        commerce,
        this.engine.reader(commerce),
        input.organizationId,
        this.clock(),
      ),
    );
  }
}
