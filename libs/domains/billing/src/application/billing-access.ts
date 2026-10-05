import {
  AccessPendingError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
} from '../domain/errors.js';
import { BILLING_PERMISSION } from './billing.constants.js';
import type { OrganizationDirectory, Person, PersonResolver } from './billing.types.js';

// Who may pay for an organization: a member with billing.manage.
export class BillingAccess {
  constructor(
    private readonly persons: PersonResolver,
    private readonly organizations: OrganizationDirectory,
  ) {}

  async assertBillingManager(sessionToken: string, organizationId: string): Promise<Person> {
    const person = await this.persons.resolve(sessionToken);
    if (!person) {
      throw new PersonNotAuthenticatedError();
    }
    if (!person.hasAccess) {
      throw new AccessPendingError();
    }
    const membership = await this.organizations.membership(organizationId, person.accountId);
    if (!membership?.permissions) {
      throw new OrganizationNotFoundError();
    }
    if (!membership.permissions.includes(BILLING_PERMISSION)) {
      throw new PermissionDeniedError(BILLING_PERMISSION);
    }
    return person;
  }
}
