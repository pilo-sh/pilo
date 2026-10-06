import { generateId } from '@pilo-platform/ids';
import { OrganizationsInvalidError, PersonalOrganizationExistsError } from '../domain/errors.js';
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
  CreateOrganizationInput,
  MemberAccess,
  OrganizationRepository,
  OrganizationSettingsRepository,
} from './organizations.types.js';

// Any person with access can create an organization of a kind the instance enables; they
// become its owner. A TEAM is named; a PERSONAL organization is not, and an account has one at
// most.
export class CreateOrganization {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly settings: OrganizationSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateOrganizationInput): Promise<MemberAccess> {
    const person = await this.access.person(input.sessionToken);
    const kind = input.kind ?? 'TEAM';
    (await this.settings.get()).assertKindEnabled(kind);
    const now = this.clock();
    const id = generateId(ORGANIZATION_ID_PREFIX);
    const owner = Membership.create({
      id: generateId(MEMBERSHIP_ID_PREFIX),
      organizationId: id,
      accountId: person.accountId,
      roleId: BUILT_IN_ROLE_IDS.owner,
      now,
    });
    if (kind === 'PERSONAL') {
      if (input.name !== undefined) {
        throw new OrganizationsInvalidError('A personal organization has no name');
      }
      const organization = Organization.createPersonal({ id, accountId: person.accountId, now });
      if (!(await this.organizations.createPersonal(organization, owner))) {
        throw new PersonalOrganizationExistsError();
      }
    } else {
      const organization = Organization.create({
        id,
        name: input.name ?? '',
        createdBy: person.accountId,
        now,
      });
      await this.organizations.create(organization, owner);
    }
    const access = await this.organizations.findAccess(id, person.accountId);
    if (!access) {
      throw new Error(`Organization ${id} was not created`);
    }
    return access;
  }
}
