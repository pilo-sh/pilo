import type { RateLimiter } from '@pilo/rate-limit';
import { TwoFactorNotEnabledError } from '../domain/errors.js';
import { guardCurrentPasswordOrRecentSignIn } from './current-password.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  DisableTwoFactorInput,
  IdentityEmailNotifier,
  TwoFactorRepository,
} from './identity.types.js';
import type { SecondFactor } from './second-factor.js';
import type { SecondStep } from './second-step.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person turns two-factor authentication off (#432), proving both their current
// password (or, without one, a recent sign-in: #32) and their second factor (a code, or a recovery
// code): a stolen session is not enough, nor a stolen session with the password. The secret and the recovery codes are removed, the
// sign-ins waiting for a second step are over, the person's other sessions end like after their
// other sensitive changes, and the account's address is told.
export class DisableTwoFactor {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly twoFactors: TwoFactorRepository,
    private readonly secondFactor: SecondFactor,
    private readonly secondStep: SecondStep,
    private readonly notifier: IdentityEmailNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: DisableTwoFactorInput): Promise<void> {
    const { session, account } = await resolveSession(
      this.authenticator,
      this.accounts,
      input.sessionToken,
    );
    await guardCurrentPasswordOrRecentSignIn(
      {
        accounts: this.accounts,
        counters: this.counters,
        rateLimiter: this.rateLimiter,
        clock: this.clock,
      },
      { account, session, clientIp: input.clientIp, currentPassword: input.currentPassword },
      (currentPassword) => this.authenticator.checkPassword(input.sessionToken, currentPassword),
    );
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.twoFactorCodePerIp, input.clientIp);
    const enrolment = await this.twoFactors.find(account.id);
    if (!enrolment || enrolment.enabledAt === null) {
      throw new TwoFactorNotEnabledError();
    }
    await this.secondFactor.prove(
      enrolment,
      'code' in input ? { code: input.code } : { recoveryCode: input.recoveryCode },
    );
    await this.twoFactors.delete(account.id);
    await this.secondStep.forget(account.id);
    await this.authenticator.revokeOtherSessions(
      account.id,
      session.sessionId,
      'credentials_changed',
    );
    await this.notifier.sendTwoFactorDisabled({
      email: account.email,
      firstName: account.firstName,
      locale: account.locale,
    });
  }
}
