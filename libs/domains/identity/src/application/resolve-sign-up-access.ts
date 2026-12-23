import type { AccessLevel } from '../domain/identity.types.js';
import type { IdentitySettingsRepository, SignUpInvitations } from './identity.types.js';

// The access a new account starts with, by password or provider: granted when the address was
// invited (#221), otherwise the instance's sign-up access. An invitation counts only for an
// address someone vouched for (#497): a password account proves it with the emailed code before
// it can be used, a provider says whether it verified it. An address a provider did not verify
// gets the instance's sign-up access, as a stranger would.
export class ResolveSignUpAccess {
  constructor(
    private readonly settings: IdentitySettingsRepository,
    private readonly invitations: SignUpInvitations,
  ) {}

  async execute(input: { email: string; emailVerified?: boolean }): Promise<AccessLevel> {
    if (input.emailVerified !== false && (await this.invitations.isInvited(input.email))) {
      return 'GRANTED';
    }
    return (await this.settings.get()).signUpAccess;
  }
}
