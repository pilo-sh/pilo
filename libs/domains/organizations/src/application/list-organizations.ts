import { ID_PATTERN } from '@pilo/ids';
import { ORGANIZATION_ID_PREFIX } from '../domain/organizations.constants.js';
import { FREE_WITHOUT_PRODUCT, ORGANIZATION_LIST_LIMITS } from './organizations.constants.js';
import type {
  AccountDirectory,
  CommerceDirectory,
  ListOrganizationsInput,
  OrganizationListCriteria,
  OrganizationListing,
  OrganizationOverview,
  OrganizationPage,
  OrganizationRepository,
} from './organizations.types.js';

// Every organization of the instance, newest first, for the admin (customers list), with its
// commercial state (#189). The query is an organization id, an owner's email address, or part of
// a name; `commerce` keeps one commercial status.
export class ListOrganizations {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly accounts: AccountDirectory,
    private readonly commerce: CommerceDirectory,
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
    if (input.commerce) {
      const scope = await this.commerce.scope(input.commerce);
      if (scope.exclude) {
        criteria.excludeOrganizationIds = scope.organizationIds;
      } else {
        criteria.organizationIds = scope.organizationIds;
      }
    }
    const listings = await this.organizations.list(criteria);
    const items = await this.withOwners(listings.slice(0, limit));
    const commerce = await this.commerce.commerceOf(items.map((item) => item.organization.id));
    return {
      items: items.map((item) =>
        Object.assign(item, {
          commerce: commerce.get(item.organization.id) ?? FREE_WITHOUT_PRODUCT,
        }),
      ),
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
