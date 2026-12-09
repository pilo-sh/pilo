import { AdminInvalidError, PrincipalNotFoundError } from '../domain/errors.js';
import { assertExternalId, principalEmail, principalName } from '../domain/principal.js';
import type {
  Clock,
  PrincipalRoster,
  UpdatedPrincipal,
  UpdatePrincipalInput,
} from './admins.types.js';

// An operator changes the display copy of a person's email, name or both (ADR-022 § 4, #411):
// once, since every application they administer shows the same person. Normalized as when the
// operator names them in an application (SetPrincipalRole); the email still identifies nobody.
// Only somebody the operator manages is found: never an admin who signs in with a password.
export class UpdatePrincipal {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly clock: Clock = () => new Date(),
  ) {}

  execute(input: UpdatePrincipalInput): Promise<UpdatedPrincipal> {
    assertExternalId(input.externalId);
    if (input.email === undefined && input.name === undefined) {
      throw new AdminInvalidError('Give an email, a name or both');
    }
    const email = input.email === undefined ? undefined : principalEmail(input.email);
    const name = input.name === undefined ? undefined : principalName(input.name);
    return this.roster.locked(async (roster) => {
      const person = await roster.findPrincipal(input.externalId);
      if (!person) {
        throw new PrincipalNotFoundError();
      }
      const profile = {
        externalId: input.externalId,
        email: email ?? person.email,
        name: name ?? person.name,
      };
      await roster.describePrincipal(person.id, profile, this.clock());
      return { adminId: person.id, ...profile };
    });
  }
}
