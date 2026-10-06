import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { AccessRequest } from '../domain/access-request.js';
import { AlreadyMemberError, OrganizationNotFoundError } from '../domain/errors.js';
import { ACCESS_REQUEST_ID_PREFIX } from '../domain/organizations.constants.js';
import type { Role } from '../domain/role.js';
import type { OrganizationAccess } from './organization-access.js';
import { ORGANIZATIONS_RATE_LIMITS } from './organizations.constants.js';
import type {
  AccessRequestRepository,
  AccountDirectory,
  Clock,
  MembershipRepository,
  OrganizationNotifier,
  OrganizationRepository,
  OrganizationSettingsRepository,
  RequestAccessInput,
  RequestAccessResult,
  RoleRepository,
} from './organizations.types.js';

// A person with access asks to join an organization they know the id of (e.g. from a link).
// Members who can invite are emailed. Asking again returns the pending request.
export class RequestAccess {
  constructor(
    private readonly deps: {
      access: OrganizationAccess;
      organizations: OrganizationRepository;
      memberships: MembershipRepository;
      requests: AccessRequestRepository;
      roles: RoleRepository;
      settings: OrganizationSettingsRepository;
      accounts: AccountDirectory;
      notifier: OrganizationNotifier;
      rateLimiter: RateLimiter;
      clock?: Clock;
    },
  ) {}

  async execute(input: RequestAccessInput): Promise<RequestAccessResult> {
    const { access, organizations, memberships, requests, settings } = this.deps;
    const person = await access.person(input.sessionToken);
    const summary = await organizations.findSummary(input.organizationId);
    // A PERSONAL organization takes no members: nothing to ask, nothing revealed.
    if (summary?.name == null || summary.kind === 'PERSONAL') {
      throw new OrganizationNotFoundError();
    }
    const organizationName = summary.name;
    if (await memberships.isMember(input.organizationId, person.accountId)) {
      throw new AlreadyMemberError();
    }
    const instance = await settings.get();
    instance.assertAccessRequestsConfigured();
    const pending = await requests.findPending(input.organizationId, person.accountId);
    if (pending) {
      return { request: pending, profile: await this.profile(person.accountId), created: false };
    }
    await this.deps.rateLimiter.consume(
      ORGANIZATIONS_RATE_LIMITS.accessRequestsPerAccount,
      person.accountId,
    );
    const request = AccessRequest.create({
      id: generateId(ACCESS_REQUEST_ID_PREFIX),
      organizationId: input.organizationId,
      accountId: person.accountId,
      message: input.message,
      now: this.deps.clock?.() ?? new Date(),
    });
    if ((await requests.insert(request)) === 'pending_exists') {
      const concurrent = await requests.findPending(input.organizationId, person.accountId);
      if (concurrent) {
        return {
          request: concurrent,
          profile: await this.profile(person.accountId),
          created: false,
        };
      }
    }

    const reviewers = await this.reviewers(input.organizationId);
    const reviewUrl = instance.accessRequestUrl(input.organizationId, request.id);
    await Promise.all(
      reviewers.map((reviewer) =>
        this.deps.notifier.sendAccessRequest({
          to: reviewer.email,
          locale: reviewer.locale,
          organizationName,
          requesterName: person.firstName,
          requesterEmail: person.email,
          message: request.toState().message ?? '',
          reviewUrl,
        }),
      ),
    );
    return { request, profile: await this.profile(person.accountId), created: true };
  }

  private async profile(accountId: string) {
    const [profile] = await this.deps.accounts.profiles([accountId]);
    return profile ?? null;
  }

  // Members whose role lets them invite.
  private async reviewers(organizationId: string) {
    const [members, roles] = await Promise.all([
      this.deps.memberships.list(organizationId),
      this.deps.roles.list('organization'),
    ]);
    const rolesById = new Map<string, Role>(roles.map((role) => [role.id, role]));
    const accountIds = members
      .filter((member) => rolesById.get(member.roleId)?.grants('members.invite'))
      .map((member) => member.accountId);
    return this.deps.accounts.profiles(accountIds);
  }
}
