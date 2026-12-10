import { generateId } from '@pilo/ids';
import { pageSlice, type PageSlice } from '@pilo/pagination';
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
  PageInput,
  SessionInput,
} from './organizations.types.js';

// The organizations of the signed-in person. With access, they always have a PERSONAL one
// while the instance ensures it (created when missing), or else a TEAM at their first visit when
// they belong to none (once per account). One page, oldest membership first.
export class ListMyOrganizations {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly settings: OrganizationSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SessionInput & PageInput): Promise<PageSlice<MemberAccess>> {
    const person = await this.access.person(input.sessionToken);
    const standing = await this.organizations.standingOf(person.accountId);
    const settings = await this.settings.get();
    // While enabled, a person with access always has their PERSONAL organization (again after
    // converting or deleting it): the database keeps one at most per account.
    if (settings.ensurePersonalOrganization && !standing.personal) {
      await this.createPersonalOrganization(person);
    } else if (!standing.member && settings.autoCreateOrganization) {
      // Read whatever the outcome: a concurrent first visit may have created it.
      await this.createFirstOrganization(person, settings);
    }
    return pageSlice(
      await this.organizations.listPageForAccount(person.accountId, input.page, 'organization'),
      input.page,
    );
  }

  private async createPersonalOrganization(person: Person): Promise<void> {
    const now = this.clock();
    const organization = Organization.createPersonal({
      id: generateId(ORGANIZATION_ID_PREFIX),
      accountId: person.accountId,
      now,
    });
    await this.organizations.createPersonal(
      organization,
      Membership.create({
        id: generateId(MEMBERSHIP_ID_PREFIX),
        organizationId: organization.id,
        accountId: person.accountId,
        roleId: BUILT_IN_ROLE_IDS.owner,
        now,
      }),
    );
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
