import {
  AccessPendingError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
} from '../domain/errors.js';
import type { Permission, Person } from '../domain/organizations.types.js';
import type {
  MemberAccess,
  OrganizationRepository,
  PersonResolver,
} from './organizations.types.js';

// Who acts, and with which rights in an organization. Shared by the runtime use cases.
export class OrganizationAccess {
  constructor(
    private readonly persons: PersonResolver,
    private readonly organizations: OrganizationRepository,
  ) {}

  // The person behind the session, with or without access (e.g. to answer an invitation).
  async authenticated(sessionToken: string): Promise<Person> {
    const person = await this.persons.resolve(sessionToken);
    if (!person) {
      throw new PersonNotAuthenticatedError();
    }
    return person;
  }

  // The person behind the session; people still on the waitlist cannot use organizations.
  async person(sessionToken: string): Promise<Person> {
    const person = await this.authenticated(sessionToken);
    if (!person.hasAccess) {
      throw new AccessPendingError();
    }
    return person;
  }

  async member(
    sessionToken: string,
    organizationId: string,
    permission?: Permission,
  ): Promise<MemberAccess & { person: Person }> {
    const person = await this.person(sessionToken);
    const access = await this.organizations.findAccess(organizationId, person.accountId);
    if (!access) {
      throw new OrganizationNotFoundError();
    }
    if (permission !== undefined && !access.role.grants(permission)) {
      throw new PermissionDeniedError(permission);
    }
    return { ...access, person };
  }
}
