import { describeMembers } from './member-views.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccountDirectory,
  MembershipRepository,
  MemberView,
  OrganizationInput,
  RoleRepository,
} from './organizations.types.js';

// Every member can see who else is in the organization.
export class ListMembers {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: OrganizationInput): Promise<MemberView[]> {
    await this.access.member(input.sessionToken, input.organizationId);
    return describeMembers(
      await this.memberships.list(input.organizationId),
      this.roles,
      this.accounts,
    );
  }
}
