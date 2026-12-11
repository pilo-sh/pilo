import { generateId } from '@pilo/ids';
import { APPLICATION_GROUP_ID_PREFIX } from '../domain/admins.constants.js';
import type { ApplicationGroupState } from '../domain/admins.types.js';
import { applicationGroupName, assertGroupExternalId } from '../domain/application-group.js';
import type { Clock, PrincipalRoster, PutApplicationGroupInput } from './admins.types.js';

// An operator names a group of applications (ADR-022 § 9), or changes the display copy of its
// name: the group is what is given, so a name left out is no name. Saying it again changes
// nothing. A group exists only once it is named here: every other route refuses an unknown one,
// so that an id mistaken for another never gives anybody a role.
export class PutApplicationGroup {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: PutApplicationGroupInput): Promise<ApplicationGroupState> {
    assertGroupExternalId(input.externalId);
    const name = applicationGroupName(input.name);
    return this.roster.locked(async (roster) => {
      const now = this.clock();
      const known = await roster.findGroup(input.externalId);
      if (known && known.name === name) {
        return known;
      }
      const group: ApplicationGroupState = known
        ? { ...known, name, updatedAt: now }
        : {
            id: generateId(APPLICATION_GROUP_ID_PREFIX),
            externalId: input.externalId,
            name,
            createdAt: now,
            updatedAt: now,
          };
      await roster.saveGroup(group);
      return group;
    });
  }
}
