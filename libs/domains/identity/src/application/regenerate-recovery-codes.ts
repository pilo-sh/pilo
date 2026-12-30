import type { RateLimiter } from '@pilo/rate-limit';
import { TwoFactorNotEnabledError } from '../domain/errors.js';
import { guardCurrentPasswordOrRecentSignIn } from './current-password.js';
import type {
  AccountRepository,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  RegenerateRecoveryCodesInput,
  TwoFactorCodes,
  TwoFactorRepository,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person replaces their recovery codes (#432), proving their current password, or a
// recent sign-in for an account without one (#32): the previous ones stop working, the new ones are
// shown once.
export class RegenerateRecoveryCodes {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly twoFactors: TwoFactorRepository,
    private readonly codes: TwoFactorCodes,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: RegenerateRecoveryCodesInput): Promise<string[]> {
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
    const recoveryCodes = this.codes.newRecoveryCodes();
    const replaced = await this.twoFactors.replaceRecoveryCodes(
      account.id,
      recoveryCodes.map((code) => this.codes.recoveryCodeHash(account.id, code)),
      this.clock(),
    );
    if (!replaced) {
      throw new TwoFactorNotEnabledError();
    }
    // New codes are new credentials: the other sessions end (ADR-028 § 4).
    await this.authenticator.revokeOtherSessions(
      account.id,
      session.sessionId,
      'credentials_changed',
    );
    return recoveryCodes;
  }
}
