import { fillPage, type PageSlice } from '@pilo/pagination';
import { describeMembers } from './member-views.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccountDirectory,
  MembershipRepository,
  MemberView,
  OrganizationInput,
  PageInput,
  RoleRepository,
} from './organizations.types.js';

// Every member can see who else is in the organization: one page, oldest first.
export class ListMembers {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: OrganizationInput & PageInput): Promise<PageSlice<MemberView>> {
    await this.access.member(input.sessionToken, input.organizationId);
    return fillPage(input.page, {
      read: (request) => this.memberships.listPage(input.organizationId, request),
      describe: (memberships) => describeMembers(memberships, this.roles, this.accounts),
      rowOf: (view) => view.membership,
    });
  }
}
