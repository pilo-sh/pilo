import {
  ApplicationLastOwnerError,
  ApplicationNotFoundError,
  PrincipalNotFoundError,
} from '../domain/errors.js';
import { assertExternalId, isSoleOwner } from '../domain/principal.js';
import type { PrincipalRoster, RemovePrincipalInput } from './admins.types.js';

// An operator takes a person out of an application (ADR-022 § 5). The application's last owner
// is never removed; a person left without any application is removed, with their sessions.
// Returns their admin id.
export class RemovePrincipal {
  constructor(private readonly roster: PrincipalRoster) {}

  execute(input: RemovePrincipalInput): Promise<string> {
    assertExternalId(input.externalId);
    return this.roster.locked(async (roster) => {
      if (!(await roster.hasApplication(input.applicationId))) {
        throw new ApplicationNotFoundError();
      }
      const adminId = await roster.findPrincipalId(input.externalId);
      const role = adminId === null ? null : await roster.roleIn(input.applicationId, adminId);
      if (adminId === null || role === null) {
        throw new PrincipalNotFoundError();
      }
      if (isSoleOwner(role, await roster.countOwners(input.applicationId))) {
        throw new ApplicationLastOwnerError();
      }
      await roster.remove(input.applicationId, adminId);
      return adminId;
    });
  }
}
