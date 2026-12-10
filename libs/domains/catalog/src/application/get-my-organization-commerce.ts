import type { PageSlice } from '@pilo/pagination';
import type { AllocationState } from '../domain/catalog.types.js';
import {
  AccessPendingError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
} from '../domain/errors.js';
import { BILLING_PERMISSION } from './catalog.constants.js';
import type {
  BillingPageInput,
  OrganizationCatalogView,
  OrganizationDirectory,
  PersonResolver,
  PurchaseView,
  SubscriptionView,
} from './catalog.types.js';
import type { DescribeOrganizationCommerce } from './describe-organization-commerce.js';

// For the signed-in person: every member sees the entitlements; subscriptions, purchases and
// allocations need billing.manage, and are read one page at a time.
export class GetMyOrganizationCommerce {
  constructor(
    private readonly persons: PersonResolver,
    private readonly organizations: OrganizationDirectory,
    private readonly describe: DescribeOrganizationCommerce,
  ) {}

  async execute(input: {
    sessionToken: string;
    organizationId: string;
    billing: boolean;
  }): Promise<OrganizationCatalogView> {
    await this.authorize(input);
    return this.describe.execute({ organizationId: input.organizationId });
  }

  async subscriptions(input: BillingPageInput): Promise<PageSlice<SubscriptionView>> {
    await this.authorize({ ...input, billing: true });
    return this.describe.subscriptionsPage(input.organizationId, input.page);
  }

  async purchases(input: BillingPageInput): Promise<PageSlice<PurchaseView>> {
    await this.authorize({ ...input, billing: true });
    return this.describe.purchasesPage(input.organizationId, input.page);
  }

  async allocations(input: BillingPageInput): Promise<PageSlice<AllocationState>> {
    await this.authorize({ ...input, billing: true });
    return this.describe.allocationsPage(input.organizationId, input.page);
  }

  private async authorize(input: {
    sessionToken: string;
    organizationId: string;
    billing: boolean;
  }): Promise<void> {
    const person = await this.persons.resolve(input.sessionToken);
    if (!person) {
      throw new PersonNotAuthenticatedError();
    }
    if (!person.hasAccess) {
      throw new AccessPendingError();
    }
    const membership = await this.organizations.membership(input.organizationId, person.accountId);
    if (!membership?.permissions) {
      throw new OrganizationNotFoundError();
    }
    if (input.billing && !membership.permissions.includes(BILLING_PERMISSION)) {
      throw new PermissionDeniedError(BILLING_PERMISSION);
    }
  }
}
