import type {
  AccessRequestRepository,
  AccountReleaseBlock,
  AccountReleaseBlocker,
  BlockingOrganization,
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
    return (await this.blockOf(accountId))?.blocker ?? null;
  }

  // What blocks, with the organizations that block: the TEAM organizations the account owns,
  // else its organizations with a running paid subscription (#404).
  async blockOf(accountId: string): Promise<AccountReleaseBlock | null> {
    const accesses = await this.organizations.listForAccount(accountId);
    const owned = accesses.filter((access) => access.role.isOwner);
    const teams = owned.filter((access) => access.organization.kind === 'TEAM');
    if (teams.length > 0) {
      return { blocker: 'OWNS_ORGANIZATIONS', organizations: teams.map(blockingOrganizationOf) };
    }
    const commerce = await this.commerce.commerceOf(owned.map(organizationIdOf));
    const paid = owned.filter(
      (access) => (commerce.get(access.organization.id)?.status ?? 'FREE') !== 'FREE',
    );
    return paid.length > 0
      ? { blocker: 'HAS_ACTIVE_SUBSCRIPTIONS', organizations: paid.map(blockingOrganizationOf) }
      : null;
  }

  // When the admin deletes the account nobody of the organization acts: the removals are reported
  // without an actor. When the person deletes their own account (#404) they are the actor.
  // Idempotent: a deleted organization or a removed membership is not seen again. Each step
  // touches another organization or request, so they run together.
  async release(accountId: string, actorAccountId?: string): Promise<void> {
    const now = this.clock();
    const accesses = await this.organizations.listForAccount(accountId);
    await Promise.all(
      accesses.map(({ organization, membership, role }) => {
        if (role.isOwner && organization.kind === 'PERSONAL') {
          organization.delete(accountId, now);
          return this.organizations.delete(organization);
        }
        return this.memberships.change(organization.id, (members) =>
          members.delete(membership.id, actorAccountId),
        );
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

function blockingOrganizationOf({ organization }: MemberAccess): BlockingOrganization {
  const { id, kind, name } = organization.toState();
  return { id, kind, name };
}
