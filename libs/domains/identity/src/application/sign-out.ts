import type { Authenticator } from './identity.types.js';

// Revokes the session; signing out an unknown or expired session succeeds as well.
export class SignOut {
  constructor(private readonly authenticator: Authenticator) {}

  execute(input: { sessionToken: string }): Promise<void> {
    return this.authenticator.signOut(input.sessionToken);
  }
}
