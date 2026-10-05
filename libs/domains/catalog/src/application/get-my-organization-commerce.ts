import {
  AccessPendingError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
} from '../domain/errors.js';
import { BILLING_PERMISSION } from './catalog.constants.js';
import type {
  OrganizationCatalogView,
  OrganizationDirectory,
  PersonResolver,
} from './catalog.types.js';
import type { DescribeOrganizationCommerce } from './describe-organization-commerce.js';

// For the signed-in person: every member sees the entitlements; subscriptions, purchases and
// allocations need billing.manage.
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
    return this.describe.execute({ organizationId: input.organizationId });
  }
}
