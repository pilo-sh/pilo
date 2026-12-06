import { OrganizationNotFoundError } from '../domain/errors.js';
import type {
  AccountDirectory,
  AdminMemberPage,
  MemberPageCriteria,
  MembershipRepository,
  OrganizationRepository,
} from './organizations.types.js';

// Admin: the members of an organization, oldest first, paged (#292).
export class ListAdminMembers {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly memberships: MembershipRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(organizationId: string, criteria: MemberPageCriteria): Promise<AdminMemberPage> {
    if ((await this.organizations.findSummary(organizationId)) === null) {
      throw new OrganizationNotFoundError();
    }
    // One more than asked tells whether a next page exists.
    const rows = await this.memberships.page(organizationId, {
      ...criteria,
      limit: criteria.limit + 1,
    });
    const page = rows.slice(0, criteria.limit);
    const emails = new Map(
      (await this.accounts.profiles(page.map((membership) => membership.accountId))).map(
        (profile) => [profile.accountId, profile.email],
      ),
    );
    return {
      items: page.map((membership) => ({
        membership,
        email: emails.get(membership.accountId) ?? null,
      })),
      nextCursor: rows.length > criteria.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
