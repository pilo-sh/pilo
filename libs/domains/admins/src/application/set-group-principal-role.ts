import { generateId } from '@pilo/ids';
import { ADMIN_ID_PREFIX } from '../domain/admins.constants.js';
import { assertGroupExternalId, isGroupSoleOwner } from '../domain/application-group.js';
import { ApplicationGroupNotFoundError, ApplicationGroupSoleOwnerError } from '../domain/errors.js';
import { assertAdminRole, principalProfile } from '../domain/principal.js';
import type {
  Clock,
  PrincipalMembership,
  PrincipalRoster,
  SetGroupPrincipalRoleInput,
} from './admins.types.js';

// An operator gives a person a role in a group, or changes it (ADR-022 § 9): once, for every
// application of the group, those it holds and those it will hold. The person is created the
// first time the operator names them, their email and name refreshed otherwise. Saying it again
// changes nothing. The last owner of a group that holds applications keeps the role. The new role
// applies to the person's open sessions at their next request: nothing copies it anywhere.
export class SetGroupPrincipalRole {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: SetGroupPrincipalRoleInput): Promise<PrincipalMembership> {
    assertGroupExternalId(input.groupExternalId);
    assertAdminRole(input.role);
    const profile = principalProfile(input);
    return this.roster.locked(async (roster) => {
      const now = this.clock();
      const group = await roster.findGroup(input.groupExternalId);
      if (!group) {
        throw new ApplicationGroupNotFoundError();
      }
      const known = await roster.findPrincipalId(profile.externalId);
      const adminId = known ?? generateId(ADMIN_ID_PREFIX);
      if (known === null) {
        await roster.addPrincipal(adminId, profile, now);
      } else {
        await roster.describePrincipal(adminId, profile, now);
        if (
          input.role !== 'owner' &&
          isGroupSoleOwner(
            await roster.groupRoleOf(group.id, adminId),
            (await roster.groupOwnerIds(group.id)).length,
            await roster.countGroupApplications(group.id),
          )
        ) {
          throw new ApplicationGroupSoleOwnerError();
        }
      }
      await roster.setGroupRole(group.id, adminId, input.role, now);
      return { adminId, role: input.role };
    });
  }
}
