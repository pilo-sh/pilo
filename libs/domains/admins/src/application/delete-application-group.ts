import { assertGroupExternalId } from '../domain/application-group.js';
import { ApplicationGroupNotEmptyError, ApplicationGroupNotFoundError } from '../domain/errors.js';
import type { DeletedApplicationGroup, PrincipalRoster } from './admins.types.js';

// An operator deletes a group (ADR-022 § 9) once it holds no application: deleting a group never
// deletes an application, nor leaves one without its roles. The roles its people held in it go
// with it, and a person left without any application or group is removed, with their sessions.
// Returns what was removed, as counts.
export class DeleteApplicationGroup {
  constructor(private readonly roster: PrincipalRoster) {}

  execute(externalId: string): Promise<DeletedApplicationGroup> {
    assertGroupExternalId(externalId);
    return this.roster.locked(async (roster) => {
      const group = await roster.findGroup(externalId);
      if (!group) {
        throw new ApplicationGroupNotFoundError();
      }
      if ((await roster.countGroupApplications(group.id)) > 0) {
        throw new ApplicationGroupNotEmptyError();
      }
      return { externalId, ...(await roster.deleteGroup(group.id)) };
    });
  }
}
