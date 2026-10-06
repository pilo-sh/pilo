import { generateId } from '@pilo-platform/ids';
import type { AccessRequest } from '../domain/access-request.js';
import { AccessRequestNotFoundError } from '../domain/errors.js';
import { Membership } from '../domain/membership.js';
import { MEMBERSHIP_ID_PREFIX } from '../domain/organizations.constants.js';
import { assignableRole } from './assignable-role.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccessRequestInput,
  AccessRequestRepository,
  AccessRequestView,
  AccountDirectory,
  Clock,
  OrganizationNotifier,
  RoleRepository,
} from './organizations.types.js';

// Members who can invite accept (with an organization role) or refuse a request; the
// requester is emailed.
export class DecideAccessRequest {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly requests: AccessRequestRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
    private readonly notifier: OrganizationNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async accept(input: AccessRequestInput & { roleId: string }): Promise<AccessRequestView> {
    return this.decide(input, async (request, caller) => {
      const role = await assignableRole(this.roles, input.roleId, caller.role);
      const now = this.clock();
      request.accept(role.id, caller.person.accountId, now);
      await this.requests.accept(
        request,
        Membership.create({
          id: generateId(MEMBERSHIP_ID_PREFIX),
          organizationId: request.organizationId,
          accountId: request.accountId,
          roleId: role.id,
          now,
        }),
      );
      return true;
    });
  }

  async refuse(input: AccessRequestInput): Promise<AccessRequestView> {
    return this.decide(input, async (request, caller) => {
      request.refuse(caller.person.accountId, this.clock());
      await this.requests.save(request);
      return false;
    });
  }

  private async decide(
    input: AccessRequestInput,
    apply: (
      request: AccessRequest,
      caller: Awaited<ReturnType<OrganizationAccess['member']>>,
    ) => Promise<boolean>,
  ): Promise<AccessRequestView> {
    const caller = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'members.invite',
    );
    const request = await this.requests.findById(input.organizationId, input.requestId);
    if (!request) {
      throw new AccessRequestNotFoundError();
    }
    const accepted = await apply(request, caller);
    const [profile] = await this.accounts.profiles([request.accountId]);
    if (profile) {
      await this.notifier.sendAccessRequestDecision({
        to: profile.email,
        locale: profile.locale,
        // Only teams receive access requests: always named.
        organizationName: caller.organization.toState().name ?? '',
        accepted,
      });
    }
    return { request, profile: profile ?? null };
  }
}
