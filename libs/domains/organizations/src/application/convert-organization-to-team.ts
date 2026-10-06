import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  MemberAccess,
  OrganizationInput,
  OrganizationRepository,
  OrganizationSettingsRepository,
} from './organizations.types.js';

// The owner turns their PERSONAL organization into a named TEAM (organization.update), so that
// they can invite. Explicit and one-way: the same id, so projects, subscriptions, purchases,
// credits, usage and billing stay exactly where they are.
export class ConvertOrganizationToTeam {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly settings: OrganizationSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput & { name: string }): Promise<MemberAccess> {
    const { person: _person, ...access } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.update',
    );
    (await this.settings.get()).assertKindEnabled('TEAM');
    access.organization.convertToTeam(input.name, this.clock());
    await this.organizations.save(access.organization);
    return access;
  }
}
