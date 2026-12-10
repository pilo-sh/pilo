import type { RateLimiter } from '@pilo/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import {
  AccountNotFoundError,
  EmailNotVerifiedError,
  InvalidCredentialsError,
} from '../domain/errors.js';
import { ATTEMPT_POLICIES, TWO_FACTOR_FIRST_STEPS } from '../domain/identity.constants.js';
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
import type { SecondStep } from './second-step.js';

// Password sign-in. 5 wrong passwords lock the address for 60 seconds; unknown addresses are
// counted the same way, so the answer never tells whether an account exists. An account with
// two-factor authentication on gets no session from its password alone (#432): the answer is that
// a second step is required, with a pending token for it.
export class SignIn {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly secondStep: SecondStep,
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
    if (result.status === 'second-factor-required') {
      return this.secondStep.require(result.accountId, TWO_FACTOR_FIRST_STEPS.password);
    }
    const account = await this.accounts.findById(result.session.accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    return refuseSuspended(this.authenticator, { session: result.session, account });
  }
}
