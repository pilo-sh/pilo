import { ID_PATTERN } from '@pilo-platform/ids';
import { ORGANIZATION_ID_PREFIX } from '../domain/organizations.constants.js';
import { ORGANIZATION_LIST_LIMITS } from './organizations.constants.js';
import type {
  AccountDirectory,
  ListOrganizationsInput,
  OrganizationListCriteria,
  OrganizationListing,
  OrganizationOverview,
  OrganizationPage,
  OrganizationRepository,
} from './organizations.types.js';

// Every organization of the instance, newest first, for the admin (customers list). The query
// is an organization id, an owner's email address, or part of a name.
export class ListOrganizations {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: ListOrganizationsInput): Promise<OrganizationPage> {
    const limit = Math.min(
      input.limit ?? ORGANIZATION_LIST_LIMITS.default,
      ORGANIZATION_LIST_LIMITS.max,
    );
    const criteria: OrganizationListCriteria = { before: input.before, limit: limit + 1 };
    const query = input.query?.trim();
    if (query) {
      if (query.startsWith(`${ORGANIZATION_ID_PREFIX}_`) && ID_PATTERN.test(query)) {
        criteria.organizationId = query;
      } else if (query.includes('@')) {
        const owner = await this.accounts.findByEmail(query);
        if (!owner) {
          return { items: [], next: null };
        }
        criteria.ownerAccountId = owner.accountId;
      } else {
        criteria.nameContains = query;
      }
    }
    const listings = await this.organizations.list(criteria);
    return {
      items: await this.withOwners(listings.slice(0, limit)),
      next: listings.length > limit ? (listings[limit - 1]?.organization.id ?? null) : null,
    };
  }

  // The organizations with these ids (not deleted), for other domains' admin lists.
  async describe(organizationIds: string[]): Promise<OrganizationOverview[]> {
    const ids = [...new Set(organizationIds)];
    if (ids.length === 0) {
      return [];
    }
    return this.withOwners(
      await this.organizations.list({ organizationIds: ids, limit: ids.length }),
    );
  }

  private async withOwners(page: OrganizationListing[]): Promise<OrganizationOverview[]> {
    const ownerIds = page.flatMap((listing) => listing.ownerAccountId ?? []);
    const emails = new Map(
      (await this.accounts.profiles(ownerIds)).map((profile) => [profile.accountId, profile.email]),
    );
    return page.map(({ ownerAccountId, ...listing }) => {
      const email = ownerAccountId ? emails.get(ownerAccountId) : undefined;
      return {
        ...listing,
        owner: ownerAccountId && email ? { accountId: ownerAccountId, email } : null,
      };
    });
  }
}
