import type { RateLimiter } from '@pilo/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import { EmailAlreadyUsedError, IdentityInvalidError } from '../domain/errors.js';
import { VERIFICATION_CODE_RESEND_SECONDS } from '../domain/identity.constants.js';
import { guardCurrentPassword } from './current-password.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  CodeSentResult,
  StartEmailChangeInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person asks for another email address, proving their current password (#404).
// A 6-digit code is emailed to the new address; the account keeps its address until the code is
// verified, and answers `pendingEmail` meanwhile. One pending change per account: a new request
// replaces the previous one, whose code no longer works. The address must be free, as for a
// sign-up; only someone who gave the account's password learns that it is not.
export class StartEmailChange {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: StartEmailChangeInput): Promise<CodeSentResult> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    const email = normalizeEmail(input.email);
    if (email === account.email) {
      throw new IdentityInvalidError('The new address is the one the account already has');
    }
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
    // As a sign-up: refused for a verified account's address, an abandoned sign-up is replaced.
    const holder = await this.accounts.findByEmail(email);
    if (holder?.emailVerified) {
      throw new EmailAlreadyUsedError();
    }
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.emailChangeCodePerAccount, account.id);
    if (holder) {
      await this.accounts.deleteUnverified(holder.id);
    }
    const previous = account.pendingEmail;
    if (previous !== null) {
      await this.authenticator.cancelEmailChange(account.email, previous);
    }
    account.startEmailChange(email, this.clock());
    await this.accounts.savePendingEmail(account);
    await this.authenticator.startEmailChange(input.sessionToken, email);
    return { email, retryAfterSeconds: VERIFICATION_CODE_RESEND_SECONDS };
  }
}
