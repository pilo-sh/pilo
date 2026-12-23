import type { RateLimiter } from '@pilo/rate-limit';
import { AccountNotFoundError, ResetTokenInvalidError } from '../domain/errors.js';
import { ATTEMPT_POLICIES, TWO_FACTOR_FIRST_STEPS } from '../domain/identity.constants.js';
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
import type { SecondStep } from './second-step.js';

// Sets the new password: every existing session is revoked (« signs out the other devices »),
// the sign-in lockout is cleared, and the device that reset the password is signed in.
// A reset is no way around two-factor authentication (#432): the link proves the address, which
// replaces the password and nothing else. With two-factor on, the new password is set, the
// sign-ins that waited for a second step are over, and this one needs its second step like any
// other: the answer is TwoFactorRequiredError and no session is opened.
export class CompletePasswordReset {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly secondStep: SecondStep,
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
    // The other links sent before this reset are spent with it (#497), and every session ends,
    // told to the application as a reset (ADR-028 § 6).
    await this.authenticator.revokePasswordResets(account.id);
    await this.authenticator.revokeSessions(account.id, 'password_reset');

    const policy = ATTEMPT_POLICIES.signIn;
    const counter =
      (await this.counters.find(policy.scope, account.email)) ??
      AttemptCounter.start(policy.scope, account.email);
    await recordSuccess(this.counters, counter);

    await this.secondStep.forget(account.id);
    const result = await this.authenticator.signInWithPassword(account.email, input.newPassword);
    if (result.status === 'second-factor-required') {
      return this.secondStep.require(account.id, TWO_FACTOR_FIRST_STEPS.passwordReset);
    }
    if (result.status !== 'signed-in') {
      throw new AccountNotFoundError();
    }
    return { session: result.session, account };
  }
}
