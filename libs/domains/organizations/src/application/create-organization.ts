import { generateId } from '@pilo-platform/ids';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import {
  BUILT_IN_ROLE_IDS,
  MEMBERSHIP_ID_PREFIX,
  ORGANIZATION_ID_PREFIX,
} from '../domain/organizations.constants.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  MemberAccess,
  OrganizationRepository,
  SessionInput,
} from './organizations.types.js';

// Any person with access can create an organization; they become its owner.
export class CreateOrganization {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput & { name: string }): Promise<MemberAccess> {
    const person = await this.access.person(input.sessionToken);
    const now = this.clock();
    const organization = Organization.create({
      id: generateId(ORGANIZATION_ID_PREFIX),
      name: input.name,
      createdBy: person.accountId,
      now,
    });
    const owner = Membership.create({
      id: generateId(MEMBERSHIP_ID_PREFIX),
      organizationId: organization.id,
      accountId: person.accountId,
      roleId: BUILT_IN_ROLE_IDS.owner,
      now,
    });
    await this.organizations.create(organization, owner);
    const access = await this.organizations.findAccess(organization.id, person.accountId);
    if (!access) {
      throw new Error(`Organization ${organization.id} was not created`);
    }
    return access;
  }
}
