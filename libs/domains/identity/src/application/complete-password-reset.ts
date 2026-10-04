import type { RateLimiter } from '@pilo-platform/rate-limit';
import { AccountNotFoundError, ResetTokenInvalidError } from '../domain/errors.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import { recordSuccess } from './attempts.js';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  CompletePasswordResetInput,
  SignedIn,
} from './identity.types.js';

// Sets the new password: every existing session is revoked (« signs out the other devices »),
// the sign-in lockout is cleared, and the device that reset the password is signed in.
export class CompletePasswordReset {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CompletePasswordResetInput): Promise<SignedIn> {
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.resetTokenPerIp, input.clientIp);
    const reset = await this.authenticator.findPasswordReset(input.token);
    const account =
      reset && reset.expiresAt > this.clock()
        ? await this.accounts.findById(reset.accountId)
        : null;
    if (
      !account ||
      (await this.authenticator.resetPassword(input.token, input.newPassword)) === 'invalid'
    ) {
      throw new ResetTokenInvalidError();
    }

    const policy = ATTEMPT_POLICIES.signIn;
    const counter =
      (await this.counters.find(policy.scope, account.email)) ??
      AttemptCounter.start(policy.scope, account.email);
    await recordSuccess(this.counters, counter);

    const result = await this.authenticator.signInWithPassword(account.email, input.newPassword);
    if (result.status !== 'signed-in') {
      throw new AccountNotFoundError();
    }
    return { session: result.session, account };
  }
}
