import type { SignInMethods } from '../domain/identity.types.js';
import type { AccountRepository, Authenticator, ListSignInMethodsInput } from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// How the signed-in person's account signs in (#424): with a password or not, and the providers
// linked to it.
export class ListSignInMethods {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
  ) {}

  async execute(input: ListSignInMethodsInput): Promise<SignInMethods> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    return this.accounts.describeSignInMethods(account.id);
  }
}
