import { generateId } from '@pilo/ids';
import { APPLICATION_ID_PREFIX } from '../domain/admins.constants.js';
import { newApplication } from '../domain/application.js';
import { ApplicationSlugTakenError } from '../domain/errors.js';
import { principalProfile } from '../domain/principal.js';
import type {
  Clock,
  CreateApplicationInput,
  CreatedApplication,
  PrincipalRoster,
} from './admins.types.js';
import { enrolPrincipal } from './enrol-principal.js';

// An operator creates an application outside any group (CreateGroupedApplication otherwise)
// for a person, who becomes its owner (ADR-022 § 5): the
// application, its copy of the built-in roles and its owner are stored together or not at all,
// so an application never exists without an owner.
export class CreateApplication {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: CreateApplicationInput): Promise<CreatedApplication> {
    const now = this.clock();
    const application = newApplication({
      id: generateId(APPLICATION_ID_PREFIX),
      slug: input.slug,
      name: input.name,
      now,
    });
    const owner = principalProfile(input.owner);
    return this.roster.locked(async (roster) => {
      if (!(await roster.createApplication(application))) {
        throw new ApplicationSlugTakenError();
      }
      const ownerId = await enrolPrincipal(roster, application.id, owner, 'owner', now);
      return { id: application.id, slug: application.slug, name: application.name, ownerId };
    });
  }
}
