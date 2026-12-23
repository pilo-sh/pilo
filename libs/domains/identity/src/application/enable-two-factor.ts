import type { RateLimiter } from '@pilo/rate-limit';
import { TwoFactorAlreadyEnabledError, TwoFactorSetupNotStartedError } from '../domain/errors.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  Clock,
  EnableTwoFactorInput,
  IdentityEmailNotifier,
  TwoFactorCodes,
  TwoFactorRepository,
} from './identity.types.js';
import type { SecondFactor } from './second-factor.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person proves a first code of their authenticator application (#432): two-factor
// authentication is on from then, and every later sign-in needs a second step. They get their
// recovery codes, once: only keyed hashes are kept. Their other sessions end (they were opened
// without a second step), the one used stays, and the account's address is told.
export class EnableTwoFactor {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly twoFactors: TwoFactorRepository,
    private readonly codes: TwoFactorCodes,
    private readonly secondFactor: SecondFactor,
    private readonly notifier: IdentityEmailNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: EnableTwoFactorInput): Promise<string[]> {
    const { session, account } = await resolveSession(
      this.authenticator,
      this.accounts,
      input.sessionToken,
    );
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.twoFactorCodePerIp, input.clientIp);
    const pending = await this.twoFactors.find(account.id);
    if (!pending) {
      throw new TwoFactorSetupNotStartedError();
    }
    if (pending.enabledAt !== null) {
      throw new TwoFactorAlreadyEnabledError();
    }
    const step = await this.secondFactor.attempt(account.id, async () =>
      this.secondFactor.step(pending, input.code),
    );
    const recoveryCodes = this.codes.newRecoveryCodes();
    const enabled = await this.twoFactors.enable(
      account.id,
      step,
      recoveryCodes.map((code) => this.codes.recoveryCodeHash(account.id, code)),
      this.clock(),
    );
    // Another request turned it on meanwhile: its recovery codes are the ones that count.
    if (!enabled) {
      throw new TwoFactorAlreadyEnabledError();
    }
    // This session proved the factor it turned on: it counts as a second step (ADR-028 § 3).
    await this.authenticator.recordSecondFactor(session.sessionId, 'otp');
    await this.authenticator.revokeOtherSessions(
      account.id,
      session.sessionId,
      'credentials_changed',
    );
    await this.notifier.sendTwoFactorEnabled({
      email: account.email,
      firstName: account.firstName,
      locale: account.locale,
    });
    return recoveryCodes;
  }
}
