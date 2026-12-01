import type { RateLimiter } from '@pilo/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import {
  AccountNotFoundError,
  EmailNotVerifiedError,
  InvalidCredentialsError,
} from '../domain/errors.js';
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

// Password sign-in. 5 wrong passwords lock the address for 60 seconds; unknown addresses are
// counted the same way, so the answer never tells whether an account exists.
export class SignIn {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { email: string; password: string; clientIp: string }): Promise<SignedIn> {
    const email = normalizeEmail(input.email);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.signInPerIp, input.clientIp);
    const policy = ATTEMPT_POLICIES.signIn;
    const counter = await assertNotLocked(this.counters, policy, email, this.clock());

    const result = await this.authenticator.signInWithPassword(email, input.password);
    if (result.status === 'invalid') {
      const { remainingAttempts } = await recordFailure(
        this.counters,
        counter,
        policy,
        this.clock(),
      );
      throw new InvalidCredentialsError(remainingAttempts);
    }
    if (result.status === 'unverified') {
      throw new EmailNotVerifiedError();
    }
    await recordSuccess(this.counters, counter);
    const account = await this.accounts.findById(result.session.accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    return refuseSuspended(this.authenticator, { session: result.session, account });
  }
}
