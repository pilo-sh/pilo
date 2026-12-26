import {
  OrganizationHasActiveSubscriptionsError,
  OrganizationNotFoundError,
} from '../domain/errors.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  CommerceDirectory,
  OrganizationInput,
  OrganizationRepository,
} from './organizations.types.js';

// Logical deletion: the organization disappears for every member, its data is kept. Refused while
// it has a running paid subscription (#512); a past one-time purchase does not block.
export class DeleteOrganization {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly organizations: OrganizationRepository,
    private readonly commerce: CommerceDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OrganizationInput): Promise<void> {
    const { organization, person } = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'organization.delete',
    );
    await assertNotPaying(this.commerce, organization.id);
    organization.delete(person.accountId, this.clock());
    await this.organizations.delete(organization);
  }
}

// The admin deletes an organization (#512): the same deletion, with no member as actor.
export class AdminDeleteOrganization {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly commerce: CommerceDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(organizationId: string): Promise<void> {
    const organization = await this.organizations.findById(organizationId);
    if (!organization) {
      throw new OrganizationNotFoundError();
    }
    await assertNotPaying(this.commerce, organization.id);
    organization.delete(null, this.clock());
    await this.organizations.delete(organization);
  }
}

async function assertNotPaying(commerce: CommerceDirectory, organizationId: string) {
  const status = (await commerce.commerceOf([organizationId])).get(organizationId)?.status;
  if ((status ?? 'FREE') !== 'FREE') {
    throw new OrganizationHasActiveSubscriptionsError();
  }
}
