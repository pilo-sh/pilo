import type { RateLimiter } from '@pilo/rate-limit';
import { guardCurrentPassword } from './current-password.js';
import type { DeleteAccount } from './delete-account.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  DeleteMyAccountInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person deletes their own account, proving their current password (#404). The
// deletion is the admin's (DeleteAccount): the same refusals, the same effects, and the person as
// the actor of the memberships that end. Every session of the account ends with it.
export class DeleteMyAccount {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly deleteAccount: DeleteAccount,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: DeleteMyAccountInput): Promise<void> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    await guardCurrentPassword(
      {
        accounts: this.accounts,
        counters: this.counters,
        rateLimiter: this.rateLimiter,
        clock: this.clock,
      },
      { account, clientIp: input.clientIp },
      () => this.authenticator.checkPassword(input.sessionToken, input.currentPassword),
    );
    await this.deleteAccount.execute(account.id, account.id);
    // The code of a pending email change dies with the account.
    if (account.pendingEmail !== null) {
      await this.authenticator.cancelEmailChange(account.email, account.pendingEmail);
    }
  }
}
