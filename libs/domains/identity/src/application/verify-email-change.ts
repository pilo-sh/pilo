import type { RateLimiter } from '@pilo/rate-limit';
import type { Account } from '../domain/account.js';
import {
  AccountNotFoundError,
  CodeExpiredError,
  EmailAlreadyUsedError,
  EmailChangeNotPendingError,
  InvalidCodeError,
} from '../domain/errors.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import { assertNotLocked, recordFailure, recordSuccess } from './attempts.js';
import { abandonEmailChange, claimPendingAddress } from './email-change.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  IdentityEmailNotifier,
  VerifyEmailChangeInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// Verifies the code emailed to the new address (#404): the account's address changes and stays
// verified, its pending change is over, its other sessions end and the previous address is told.
// The address must still be free: someone may have taken it since the change was asked.
// 3 wrong codes lock the account's verification for 15 minutes, as for the sign-up code.
export class VerifyEmailChange {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly notifier: IdentityEmailNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: VerifyEmailChangeInput): Promise<Account> {
    const { session, account } = await resolveSession(
      this.authenticator,
      this.accounts,
      input.sessionToken,
    );
    const newEmail = account.pendingEmail;
    if (newEmail === null) {
      throw new EmailChangeNotPendingError();
    }
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.emailChangeVerifyPerIp, input.clientIp);
    const policy = ATTEMPT_POLICIES.emailChangeCode;
    const counter = await assertNotLocked(this.counters, policy, account.id, this.clock());
    await claimPendingAddress(this.authenticator, this.accounts, account, newEmail, this.clock);

    const result = await this.authenticator.verifyEmailChange(
      input.sessionToken,
      newEmail,
      input.code,
    );
    if (result === 'expired') {
      throw new CodeExpiredError();
    }
    if (result === 'invalid') {
      const { remainingAttempts } = await recordFailure(
        this.counters,
        counter,
        policy,
        this.clock(),
      );
      throw new InvalidCodeError(remainingAttempts);
    }
    if (result === 'taken') {
      await abandonEmailChange(this.authenticator, this.accounts, account, this.clock);
      throw new EmailAlreadyUsedError();
    }
    await recordSuccess(this.counters, counter);
    await this.authenticator.revokeOtherSessions(
      account.id,
      session.sessionId,
      'credentials_changed',
    );
    // A link sent to the old address resets nothing any more.
    await this.authenticator.revokePasswordResets(account.id);
    const changed = await this.accounts.findById(account.id);
    if (!changed) {
      throw new AccountNotFoundError();
    }
    await this.notifier.sendEmailChanged({
      previousEmail: account.email,
      newEmail,
      firstName: changed.firstName,
      locale: changed.locale,
    });
    return changed;
  }
}
