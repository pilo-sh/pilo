import { pageSlice, type PageSlice } from '@pilo/pagination';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccessRequestRepository,
  AccessRequestView,
  AccountDirectory,
  OrganizationInput,
  PageInput,
} from './organizations.types.js';

// One page of the pending access requests of an organization (members.invite), oldest first.
export class ListAccessRequests {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly requests: AccessRequestRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: OrganizationInput & PageInput): Promise<PageSlice<AccessRequestView>> {
    await this.access.member(input.sessionToken, input.organizationId, 'members.invite');
    const page = pageSlice(
      await this.requests.listPendingPage(input.organizationId, input.page),
      input.page,
    );
    const profiles = await this.accounts.profiles(page.items.map((request) => request.accountId));
    return {
      items: page.items.map((request) => ({
        request,
        profile: profiles.find((profile) => profile.accountId === request.accountId) ?? null,
      })),
      next: page.next,
    };
  }
}
