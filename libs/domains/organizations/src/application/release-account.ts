import type {
  AccessRequestRepository,
  AccountReleaseBlocker,
  Clock,
  CommerceDirectory,
  MemberAccess,
  MembershipRepository,
  OrganizationRepository,
} from './organizations.types.js';

// What the organizations domain does when the admin deletes an account (#216): its PERSONAL
// organization goes with it (logical deletion), it leaves the other organizations and its pending
// access requests are cancelled. An owner of a TEAM organization, or an account whose
// organization has a running paid subscription, is refused first.
export class ReleaseAccount {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly memberships: MembershipRepository,
    private readonly accessRequests: AccessRequestRepository,
    private readonly commerce: CommerceDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async blockerOf(accountId: string): Promise<AccountReleaseBlocker | null> {
    const accesses = await this.organizations.listForAccount(accountId);
    const owned = accesses.filter((access) => access.role.isOwner);
    if (owned.some((access) => access.organization.kind === 'TEAM')) {
      return 'OWNS_ORGANIZATIONS';
    }
    const commerce = await this.commerce.commerceOf(owned.map(organizationIdOf));
    return [...commerce.values()].some((item) => item.status !== 'FREE')
      ? 'HAS_ACTIVE_SUBSCRIPTIONS'
      : null;
  }

  // Nobody of the organization acts here: the removals are reported without an actor.
  // Idempotent: a deleted organization or a removed membership is not seen again. Each step
  // touches another organization or request, so they run together.
  async release(accountId: string): Promise<void> {
    const now = this.clock();
    const accesses = await this.organizations.listForAccount(accountId);
    await Promise.all(
      accesses.map(({ organization, membership, role }) => {
        if (role.isOwner && organization.kind === 'PERSONAL') {
          organization.delete(accountId, now);
          return this.organizations.delete(organization);
        }
        return this.memberships.change(organization.id, (members) => members.delete(membership.id));
      }),
    );
    const requests = await this.accessRequests.listPendingOf(accountId);
    await Promise.all(
      requests.map((request) => {
        request.cancel(now);
        return this.accessRequests.save(request);
      }),
    );
  }
}

function organizationIdOf(access: MemberAccess): string {
  return access.organization.id;
}
