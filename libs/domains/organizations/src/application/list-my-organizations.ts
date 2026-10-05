import { generateId } from '@pilo-platform/ids';
import { Membership } from '../domain/membership.js';
import type { OrganizationSettings } from '../domain/organization-settings.js';
import { Organization } from '../domain/organization.js';
import {
  BUILT_IN_ROLE_IDS,
  MEMBERSHIP_ID_PREFIX,
  ORGANIZATION_ID_PREFIX,
} from '../domain/organizations.constants.js';
import type { Person } from '../domain/organizations.types.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  MemberAccess,
  OrganizationRepository,
  OrganizationSettingsRepository,
  SessionInput,
} from './organizations.types.js';

// The organizations of the signed-in person. At their first visit with access, an
// organization is created for them when the instance enables it (once per account).
export class ListMyOrganizations {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly settings: OrganizationSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput): Promise<MemberAccess[]> {
    const person = await this.access.person(input.sessionToken);
    const current = await this.organizations.listForAccount(person.accountId);
    if (current.length > 0) {
      return current;
    }
    const settings = await this.settings.get();
    if (!settings.autoCreateOrganization) {
      return current;
    }
    // Read again whatever the outcome: a concurrent first visit may have created it.
    await this.createFirstOrganization(person, settings);
    return this.organizations.listForAccount(person.accountId);
  }

  private async createFirstOrganization(
    person: Person,
    settings: OrganizationSettings,
  ): Promise<void> {
    const now = this.clock();
    const organization = Organization.create({
      id: generateId(ORGANIZATION_ID_PREFIX),
      name: settings.defaultNameFor(person.firstName),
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
    await this.organizations.createAutomatically(organization, owner);
  }
}
