import type { OrganizationAccess } from './organization-access.js';
import type {
  AccessRequestRepository,
  AccessRequestView,
  AccountDirectory,
  OrganizationInput,
} from './organizations.types.js';

// Pending access requests of an organization (members.invite).
export class ListAccessRequests {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly requests: AccessRequestRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(input: OrganizationInput): Promise<AccessRequestView[]> {
    await this.access.member(input.sessionToken, input.organizationId, 'members.invite');
    const requests = await this.requests.listPending(input.organizationId);
    const profiles = await this.accounts.profiles(requests.map((request) => request.accountId));
    return requests.map((request) => ({
      request,
      profile: profiles.find((profile) => profile.accountId === request.accountId) ?? null,
    }));
  }
}
