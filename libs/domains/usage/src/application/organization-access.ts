import {
  AccessPendingError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
} from '../domain/errors.js';
import type { OrganizationDirectory, PersonResolver } from './usage.types.js';

// Who may read an organization's credits and usage.
export class OrganizationAccess {
  constructor(
    private readonly persons: PersonResolver,
    private readonly organizations: OrganizationDirectory,
  ) {}

  async assertExists(organizationId: string): Promise<void> {
    if (!(await this.organizations.membership(organizationId, ''))) {
      throw new OrganizationNotFoundError();
    }
  }

  // A member with access, holding `permission` when given.
  async assertMember(
    sessionToken: string,
    organizationId: string,
    permission?: string,
  ): Promise<void> {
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
    if (permission !== undefined && !membership.permissions.includes(permission)) {
      throw new PermissionDeniedError(permission);
    }
  }
}
