import { abandonEmailChange } from './email-change.js';
import type { AccountRepository, Authenticator, Clock } from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person gives up their pending email change: the code sent no longer works.
// Succeeds as well when nothing was pending.
export class CancelEmailChange {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { sessionToken: string }): Promise<void> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    await abandonEmailChange(this.authenticator, this.accounts, account, this.clock);
  }
}
