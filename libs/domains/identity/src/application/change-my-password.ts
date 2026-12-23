import type { RateLimiter } from '@pilo/rate-limit';
import { guardCurrentPassword } from './current-password.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  ChangeMyPasswordInput,
  Clock,
  IdentityEmailNotifier,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person changes their password, proving the current one (#404). Their other
// sessions end, the one that changed it stays open, and the account's address is told (#219).
export class ChangeMyPassword {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly notifier: IdentityEmailNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ChangeMyPasswordInput): Promise<void> {
    const { session, account } = await resolveSession(
      this.authenticator,
      this.accounts,
      input.sessionToken,
    );
    await guardCurrentPassword(
      {
        accounts: this.accounts,
        counters: this.counters,
        rateLimiter: this.rateLimiter,
        clock: this.clock,
      },
      { account, clientIp: input.clientIp },
      async () =>
        (await this.authenticator.changePassword(
          input.sessionToken,
          input.currentPassword,
          input.newPassword,
        )) === 'changed',
    );
    await this.authenticator.revokeOtherSessions(
      account.id,
      session.sessionId,
      'credentials_changed',
    );
    await this.authenticator.revokePasswordResets(account.id);
    await this.notifier.sendPasswordChanged({
      email: account.email,
      firstName: account.firstName,
      locale: account.locale,
    });
  }
}
