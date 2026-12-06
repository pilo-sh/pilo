import type { AccessLevel } from '../domain/identity.types.js';
import type { IdentitySettingsRepository, SignUpInvitations } from './identity.types.js';

// The access a new account starts with, by password or provider: granted when the address was
// invited (#221), otherwise the instance's sign-up access.
export class ResolveSignUpAccess {
  constructor(
    private readonly settings: IdentitySettingsRepository,
    private readonly invitations: SignUpInvitations,
  ) {}

  async execute(input: { email: string }): Promise<AccessLevel> {
    if (await this.invitations.isInvited(input.email)) {
      return 'GRANTED';
    }
    return (await this.settings.get()).signUpAccess;
  }
}
