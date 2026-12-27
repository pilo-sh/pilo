import type { Organization } from '../domain/organization.js';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import {
  LastOwnerError,
  MembershipNotFoundError,
  OrganizationNotFoundError,
  OrganizationsInvalidError,
  RoleNotFoundError,
} from '../domain/errors.js';
import type { Role } from '../domain/role.js';
import type {
  Clock,
  MembershipRepository,
  OrganizationRepository,
  RoleRepository,
} from './organizations.types.js';

// The admin manages an organization's members (#531) with the members' own rules, as an owner
// would: an organization role only, and always at least one owner. No member acts: the events
// carry no actor.
export class AdminMembers {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async changeRole(input: {
    organizationId: string;
    membershipId: string;
    roleId: string;
  }): Promise<void> {
    await this.organization(input.organizationId);
    const role = await this.organizationRole(input.roleId);
    await this.memberships.change(input.organizationId, async (members) => {
      const target = await members.findById(input.membershipId);
      if (!target) {
        throw new MembershipNotFoundError();
      }
      if (
        target.roleId === BUILT_IN_ROLE_IDS.owner &&
        !role.isOwner &&
        (await members.countWithRole(BUILT_IN_ROLE_IDS.owner)) <= 1
      ) {
        throw new LastOwnerError();
      }
      target.changeRole(role.id, this.clock());
      await members.save(target);
    });
  }

  async remove(input: { organizationId: string; membershipId: string }): Promise<void> {
    await this.organization(input.organizationId);
    await this.memberships.change(input.organizationId, async (members) => {
      const target = await members.findById(input.membershipId);
      if (!target) {
        throw new MembershipNotFoundError();
      }
      if (
        target.roleId === BUILT_IN_ROLE_IDS.owner &&
        (await members.countWithRole(BUILT_IN_ROLE_IDS.owner)) <= 1
      ) {
        throw new LastOwnerError();
      }
      await members.delete(target.id);
    });
  }

  // The member becomes the owner; every other owner takes `previousOwnerRoleId`, in one change.
  async transferOwnership(input: {
    organizationId: string;
    membershipId: string;
    previousOwnerRoleId: string;
  }): Promise<void> {
    await this.organization(input.organizationId);
    const previous = await this.organizationRole(input.previousOwnerRoleId);
    if (previous.isOwner) {
      throw new OrganizationsInvalidError('previousOwnerRoleId must not be the owner role');
    }
    const owners = (await this.memberships.list(input.organizationId)).filter(
      (membership) =>
        membership.roleId === BUILT_IN_ROLE_IDS.owner && membership.id !== input.membershipId,
    );
    const now = this.clock();
    await this.memberships.change(input.organizationId, async (members) => {
      const target = await members.findById(input.membershipId);
      if (!target) {
        throw new MembershipNotFoundError();
      }
      if (target.roleId !== BUILT_IN_ROLE_IDS.owner) {
        target.changeRole(BUILT_IN_ROLE_IDS.owner, now);
        await members.save(target);
      }
      // Within the lock, one after the other: each save reports its own event.
      await owners.reduce(async (done, { id }) => {
        await done;
        const owner = await members.findById(id);
        if (owner && owner.roleId === BUILT_IN_ROLE_IDS.owner) {
          owner.changeRole(previous.id, now);
          await members.save(owner);
        }
      }, Promise.resolve());
    });
  }

  private async organization(organizationId: string): Promise<Organization> {
    const organization = await this.organizations.findById(organizationId);
    if (!organization) {
      throw new OrganizationNotFoundError();
    }
    return organization;
  }

  private async organizationRole(roleId: string): Promise<Role> {
    const role = await this.roles.findById(roleId);
    if (!role) {
      throw new RoleNotFoundError();
    }
    if (role.scope !== 'organization') {
      throw new OrganizationsInvalidError('Members hold an organization role');
    }
    return role;
  }
}
