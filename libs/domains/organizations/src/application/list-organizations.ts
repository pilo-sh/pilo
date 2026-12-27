import { ID_PATTERN } from '@pilo/ids';
import { ORGANIZATION_ID_PREFIX } from '../domain/organizations.constants.js';
import { OrganizationExportTooLargeError } from '../domain/errors.js';
import {
  FREE_WITHOUT_PRODUCT,
  ORGANIZATION_EXPORT_MAX_ROWS,
  ORGANIZATION_RANK_DEPTH,
  ORGANIZATION_LIST_LIMITS,
} from './organizations.constants.js';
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
    const criteria = await this.criteria(input, limit + 1);
    if (!criteria) {
      return { items: [], next: null };
    }
    const sort = input.sort ?? 'created';
    if (sort !== 'created') {
      // One page of the highest amounts, in their order; no next page (#532).
      const ranked = intersect(
        await this.commerce.rank(sort, input.currency ?? '', ORGANIZATION_RANK_DEPTH),
        criteria.organizationIds,
      );
      if (ranked.length === 0) {
        return { items: [], next: null };
      }
      const listings = await this.organizations.list({
        ...criteria,
        organizationIds: ranked,
        before: undefined,
        limit: ranked.length,
      });
      const order = new Map(ranked.map((id, index) => [id, index]));
      const sorted = listings.toSorted(
        (a, b) => (order.get(a.organization.id) ?? 0) - (order.get(b.organization.id) ?? 0),
      );
      return { items: await this.describeCommerce(sorted.slice(0, limit)), next: null };
    }
    const listings = await this.organizations.list(criteria);
    return {
      items: await this.describeCommerce(listings.slice(0, limit)),
      next: listings.length > limit ? (listings[limit - 1]?.organization.id ?? null) : null,
    };
  }

  // Every organization the filters keep, newest first, for the CSV export (#532); refused beyond
  // ORGANIZATION_EXPORT_MAX_ROWS rather than cut silently.
  async export(input: Omit<ListOrganizationsInput, 'before' | 'limit'>) {
    if ((input.sort ?? 'created') !== 'created') {
      return (await this.execute({ ...input, limit: ORGANIZATION_LIST_LIMITS.max })).items;
    }
    const criteria = await this.criteria(input, ORGANIZATION_EXPORT_MAX_ROWS + 1);
    if (!criteria) {
      return [];
    }
    const listings = await this.organizations.list(criteria);
    if (listings.length > ORGANIZATION_EXPORT_MAX_ROWS) {
      throw new OrganizationExportTooLargeError(ORGANIZATION_EXPORT_MAX_ROWS);
    }
    return this.describeCommerce(listings);
  }

  // The repository criteria of the filters; null when nothing can match.
  private async criteria(
    input: ListOrganizationsInput,
    limit: number,
  ): Promise<OrganizationListCriteria | null> {
    const criteria: OrganizationListCriteria = { before: input.before, limit };
    const query = input.query?.trim();
    if (query) {
      if (query.startsWith(`${ORGANIZATION_ID_PREFIX}_`) && ID_PATTERN.test(query)) {
        criteria.organizationId = query;
      } else if (query.includes('@')) {
        const owner = await this.accounts.findByEmail(query);
        if (!owner) {
          return null;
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
    return criteria;
  }

  private async describeCommerce(listings: OrganizationListing[]) {
    const items = await this.withOwners(listings);
    const commerce = await this.commerce.commerceOf(items.map((item) => item.organization.id));
    return items.map((item) =>
      Object.assign(item, {
        commerce: commerce.get(item.organization.id) ?? FREE_WITHOUT_PRODUCT,
      }),
    );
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

// The ranked ids a filter keeps, in their order.
function intersect(ranked: string[], kept: string[] | undefined): string[] {
  if (!kept) {
    return ranked;
  }
  const allowed = new Set(kept);
  return ranked.filter((id) => allowed.has(id));
}
