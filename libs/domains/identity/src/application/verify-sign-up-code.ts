import type { RateLimiter } from '@pilo/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import { AccountNotFoundError, CodeExpiredError, InvalidCodeError } from '../domain/errors.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import { refuseSuspended } from './suspension.js';
import { assertNotLocked, recordFailure, recordSuccess } from './attempts.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  SignedIn,
} from './identity.types.js';

// Verifies the emailed code: the email becomes verified and the person is signed in.
// 3 wrong codes lock the address for 15 minutes.
export class VerifySignUpCode {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { email: string; code: string; clientIp: string }): Promise<SignedIn> {
    const email = normalizeEmail(input.email);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.verifyCodePerIp, input.clientIp);
    const policy = ATTEMPT_POLICIES.signUpCode;
    const counter = await assertNotLocked(this.counters, policy, email, this.clock());

    const result = await this.authenticator.verifyEmailCode(email, input.code);
    if (result.status === 'expired') {
      throw new CodeExpiredError();
    }
    if (result.status === 'invalid') {
      const { remainingAttempts } = await recordFailure(
        this.counters,
        counter,
        policy,
        this.clock(),
      );
      throw new InvalidCodeError(remainingAttempts);
    }
    await recordSuccess(this.counters, counter);
    const account = await this.accounts.findById(result.session.accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    return refuseSuspended(this.authenticator, { session: result.session, account });
  }
}
