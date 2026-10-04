import type { AccountRepository, Authenticator, CurrentSession } from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// « Who is this session token, with which access »: checked by the BFF on every request.
export class GetCurrentSession {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
  ) {}

  execute(input: { sessionToken: string }): Promise<CurrentSession> {
    return resolveSession(this.authenticator, this.accounts, input.sessionToken);
  }
}
