import { ApplicationGroupedError, ApplicationNotFoundError } from '../domain/errors.js';
import { assertAdminRole, principalProfile } from '../domain/principal.js';
import type {
  Clock,
  PrincipalMembership,
  PrincipalRoster,
  SetPrincipalRoleInput,
} from './admins.types.js';
import { enrolPrincipal } from './enrol-principal.js';

// An operator makes a person an admin of an application, or changes their role there (ADR-022
// § 5), for an application outside any group. Saying it again changes nothing. The new role applies to the person's open sessions at
// their next request.
export class SetPrincipalRole {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: SetPrincipalRoleInput): Promise<PrincipalMembership> {
    assertAdminRole(input.role);
    const profile = principalProfile(input);
    return this.roster.locked(async (roster) => {
      if (!(await roster.hasApplication(input.applicationId))) {
        throw new ApplicationNotFoundError();
      }
      // A grouped application takes its roles from its group alone (ADR-022 § 9).
      if (await roster.groupOf(input.applicationId)) {
        throw new ApplicationGroupedError();
      }
      const adminId = await enrolPrincipal(
        roster,
        input.applicationId,
        profile,
        input.role,
        this.clock(),
      );
      return { adminId, role: input.role };
    });
  }
}
