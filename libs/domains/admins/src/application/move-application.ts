import { assertGroupExternalId } from '../domain/application-group.js';
import {
  ApplicationDefaultError,
  ApplicationGroupNotFoundError,
  ApplicationGroupWithoutOwnerError,
  ApplicationNotFoundError,
} from '../domain/errors.js';
import type {
  Clock,
  MoveApplicationInput,
  MovedApplication,
  PrincipalRoster,
} from './admins.types.js';

// An operator puts an application in a group, moves it to another one or takes it out of any
// (ADR-022 § 9), in one transaction under the lock of the roles. The application always ends
// with an owner, and with one source of roles:
// - into a group, which must have an owner: the roles held in the application itself are
//   removed, since a grouped application takes its roles from its group alone. Whoever must keep
//   their access is given a role in the group first;
// - from a group to another: nothing is copied, the roles are the new group's from the next
//   request on;
// - out of any group: the owners of the group it leaves become owners of the application itself,
//   and nobody else keeps a role there. Whatever role was once held in the application itself is
//   removed first: an old one never comes back.
// The instance's default application is never grouped. Moving it where it is changes nothing.
export class MoveApplication {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: MoveApplicationInput): Promise<MovedApplication> {
    if (input.group !== null) {
      assertGroupExternalId(input.group);
    }
    return this.roster.locked(async (roster) => {
      const now = this.clock();
      const application = await roster.findApplication(input.applicationId);
      if (!application) {
        throw new ApplicationNotFoundError();
      }
      const current = await roster.groupOf(input.applicationId);
      const target = input.group === null ? null : await roster.findGroup(input.group);
      if (input.group !== null && target === null) {
        throw new ApplicationGroupNotFoundError();
      }
      const moved: MovedApplication = {
        id: input.applicationId,
        slug: application.slug,
        name: application.name,
        group: target?.externalId ?? null,
        previousGroup: current?.externalId ?? null,
        rolesRemoved: 0,
        principalsRemoved: 0,
        ownersKept: 0,
      };
      if ((current?.id ?? null) === (target?.id ?? null)) {
        return moved;
      }
      if (application.isDefault) {
        throw new ApplicationDefaultError('The default application belongs to no group');
      }
      if (target !== null) {
        if ((await roster.groupOwnerIds(target.id)).length === 0) {
          throw new ApplicationGroupWithoutOwnerError();
        }
        const cleared = await roster.clearRoles(input.applicationId);
        await roster.setApplicationGroup(input.applicationId, target.id, now);
        return {
          ...moved,
          rolesRemoved: cleared.memberships,
          principalsRemoved: cleared.principals,
        };
      }
      // Out of its group: read before the group is left, they are the application's owners.
      const owners = current === null ? [] : await roster.groupOwnerIds(current.id);
      if (owners.length === 0) {
        throw new ApplicationGroupWithoutOwnerError();
      }
      await roster.clearRoles(input.applicationId);
      await roster.setApplicationGroup(input.applicationId, null, now);
      for (const adminId of owners) {
        // One owner after the other, on the transaction's single connection.
        // oxlint-disable-next-line no-await-in-loop
        await roster.setRole(input.applicationId, adminId, 'owner', now);
      }
      return { ...moved, ownersKept: owners.length };
    });
  }
}
