import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import {
  LastOwnerError,
  MembershipNotFoundError,
  OwnerRequiredError,
  PermissionDeniedError,
} from '../domain/errors.js';
import type { OrganizationAccess } from './organization-access.js';
import type { MembershipInput, MembershipRepository } from './organizations.types.js';

// Removes a member (members.manage) or leaves the organization (own membership). Only owners
// remove an owner, and the last owner cannot leave.
export class RemoveMember {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly memberships: MembershipRepository,
  ) {}

  async execute(input: MembershipInput): Promise<void> {
    const caller = await this.access.member(input.sessionToken, input.organizationId);
    const leaving = caller.membership.id === input.membershipId;
    if (!leaving && !caller.role.grants('members.manage')) {
      throw new PermissionDeniedError('members.manage');
    }
    await this.memberships.change(input.organizationId, async (members) => {
      const target = await members.findById(input.membershipId);
      if (!target) {
        throw new MembershipNotFoundError();
      }
      if (target.roleId === BUILT_IN_ROLE_IDS.owner) {
        if (!leaving && !caller.role.isOwner) {
          throw new OwnerRequiredError();
        }
        if ((await members.countWithRole(BUILT_IN_ROLE_IDS.owner)) <= 1) {
          throw new LastOwnerError();
        }
      }
      await members.delete(target.id, caller.person.accountId);
    });
  }
}
