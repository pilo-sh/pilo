import { InvitationEmailMismatchError, InvitationNotFoundError } from '../domain/errors.js';
import type { ProjectInvitation } from '../domain/project-invitation.js';
import type { Person } from '../domain/projects.types.js';
import type { ProjectAccess } from './project-access.js';
import type {
  InvitationTokenInput,
  ProjectInvitationRepository,
  TokenGenerator,
} from './projects.types.js';

// The invitation behind a link, for the signed-in person it was sent to.
export async function invitationForPerson(
  deps: {
    access: ProjectAccess;
    invitations: ProjectInvitationRepository;
    tokens: TokenGenerator;
  },
  input: InvitationTokenInput,
): Promise<{ person: Person; invitation: ProjectInvitation }> {
  const person = await deps.access.authenticated(input.sessionToken);
  const invitation = await deps.invitations.findByTokenHash(deps.tokens.hash(input.token));
  if (!invitation) {
    throw new InvitationNotFoundError();
  }
  if (invitation.email !== person.email.toLowerCase()) {
    throw new InvitationEmailMismatchError();
  }
  return { person, invitation };
}
