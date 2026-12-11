import { generateId } from '@pilo/ids';
import { APPLICATION_ID_PREFIX } from '../domain/admins.constants.js';
import { newApplication } from '../domain/application.js';
import { assertGroupExternalId } from '../domain/application-group.js';
import {
  ApplicationGroupNotFoundError,
  ApplicationGroupWithoutOwnerError,
  ApplicationSlugTakenError,
} from '../domain/errors.js';
import type {
  Clock,
  CreatedGroupedApplication,
  CreateGroupedApplicationInput,
  PrincipalRoster,
} from './admins.types.js';

// An operator creates an application in a group (ADR-022 § 9): the people of the group hold
// their role in it at once, and its owners are its owners. The application, its copy of the
// built-in roles and its place in the group are stored together or not at all; the group must
// have an owner, so an application never exists without one. No owner is named for it: one given
// beside a group would either be ignored or gain a role in every application of the group.
export class CreateGroupedApplication {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: CreateGroupedApplicationInput): Promise<CreatedGroupedApplication> {
    const application = newApplication({
      id: generateId(APPLICATION_ID_PREFIX),
      slug: input.slug,
      name: input.name,
      now: this.clock(),
    });
    assertGroupExternalId(input.group);
    return this.roster.locked(async (roster) => {
      const group = await roster.findGroup(input.group);
      if (!group) {
        throw new ApplicationGroupNotFoundError();
      }
      if ((await roster.groupOwnerIds(group.id)).length === 0) {
        throw new ApplicationGroupWithoutOwnerError();
      }
      if (!(await roster.createApplication(application, group.id))) {
        throw new ApplicationSlugTakenError();
      }
      return {
        id: application.id,
        slug: application.slug,
        name: application.name,
        group: group.externalId,
      };
    });
  }
}
