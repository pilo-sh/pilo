import { assertGroupExternalId, isGroupSoleOwner } from '../domain/application-group.js';
import {
  ApplicationGroupNotFoundError,
  ApplicationGroupSoleOwnerError,
  PrincipalNotFoundError,
} from '../domain/errors.js';
import { assertExternalId } from '../domain/principal.js';
import type {
  PrincipalRoster,
  RemoveGroupPrincipalInput,
  RemovedGroupPrincipal,
} from './admins.types.js';

// An operator takes a person out of a group (ADR-022 § 9): one operation ends their role in
// every application of the group, since that role is read from the group at each request. Every
// console session and one-time sign-in token of theirs ends with it, whatever else they still
// administer: they sign in again through the operator. The last owner of a group that holds
// applications is never removed; a person left without any application or group is removed.
export class RemoveGroupPrincipal {
  constructor(private readonly roster: PrincipalRoster) {}

  execute(input: RemoveGroupPrincipalInput): Promise<RemovedGroupPrincipal> {
    assertGroupExternalId(input.groupExternalId);
    assertExternalId(input.externalId);
    return this.roster.locked(async (roster) => {
      const group = await roster.findGroup(input.groupExternalId);
      if (!group) {
        throw new ApplicationGroupNotFoundError();
      }
      const adminId = await roster.findPrincipalId(input.externalId);
      const role = adminId === null ? null : await roster.groupRoleOf(group.id, adminId);
      if (adminId === null || role === null) {
        throw new PrincipalNotFoundError();
      }
      if (
        isGroupSoleOwner(
          role,
          (await roster.groupOwnerIds(group.id)).length,
          await roster.countGroupApplications(group.id),
        )
      ) {
        throw new ApplicationGroupSoleOwnerError();
      }
      return { adminId, ...(await roster.removeFromGroup(group.id, adminId)) };
    });
  }
}
