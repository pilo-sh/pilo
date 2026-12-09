import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import {
  LastOwnerError,
  MembershipNotFoundError,
  OrganizationsInvalidError,
  OwnerRequiredError,
  RoleNotFoundError,
} from '../domain/errors.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  AccountDirectory,
  Clock,
  MembershipInput,
  MembershipRepository,
  MemberView,
  RoleRepository,
} from './organizations.types.js';

// Needs members.manage; only owners give or take the owner role, and the last owner keeps it.
export class ChangeMemberRole {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly accounts: AccountDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: MembershipInput & { roleId: string }): Promise<MemberView> {
    const caller = await this.access.member(
      input.sessionToken,
      input.organizationId,
      'members.manage',
    );
    const role = await this.roles.findById(input.roleId);
    if (!role) {
      throw new RoleNotFoundError();
    }
    if (role.scope !== 'organization') {
      throw new OrganizationsInvalidError('Members hold an organization role');
    }
    const membership = await this.memberships.change(input.organizationId, async (members) => {
      const target = await members.findById(input.membershipId);
      if (!target) {
        throw new MembershipNotFoundError();
      }
      const touchesOwner = role.isOwner || target.roleId === BUILT_IN_ROLE_IDS.owner;
      if (touchesOwner && !caller.role.isOwner) {
        throw new OwnerRequiredError();
      }
      if (
        target.roleId === BUILT_IN_ROLE_IDS.owner &&
        !role.isOwner &&
        (await members.countWithRole(BUILT_IN_ROLE_IDS.owner)) <= 1
      ) {
        throw new LastOwnerError();
      }
      target.changeRole(role.id, this.clock());
      await members.save(target, caller.person.accountId);
      return target;
    });
    const [profile] = await this.accounts.profiles([membership.accountId]);
    return { membership, role, profile: profile ?? null };
  }
}
