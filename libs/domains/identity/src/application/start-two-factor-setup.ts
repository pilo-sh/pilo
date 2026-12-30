import type { SecretCipher } from '@pilo/encryption';
import type { RateLimiter } from '@pilo/rate-limit';
import { TwoFactorAlreadyEnabledError } from '../domain/errors.js';
import { guardCurrentPasswordOrRecentSignIn } from './current-password.js';
import type {
  AccountRepository,
  ApplicationNaming,
  AttemptCounterRepository,
  Authenticator,
  Clock,
  StartTwoFactorSetupInput,
  TwoFactorCodes,
  TwoFactorRepository,
  TwoFactorSetup,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person starts turning two-factor authentication on (#432), proving their current
// password like their other sensitive changes (same count, same limits), or, for an account that
// signs in with providers only, a sign-in of the last minutes (#32). They get a secret for their
// authenticator application; it is pending, and protects nothing, until a first code proves they
// hold it (EnableTwoFactor). Asking again replaces the pending secret.
export class StartTwoFactorSetup {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly counters: AttemptCounterRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly twoFactors: TwoFactorRepository,
    private readonly codes: TwoFactorCodes,
    private readonly cipher: SecretCipher,
    private readonly naming: ApplicationNaming,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: StartTwoFactorSetupInput): Promise<TwoFactorSetup> {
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
    const secret = this.codes.newSecret();
    const saved = await this.twoFactors.savePending(
      account.id,
      this.cipher.encrypt(secret),
      this.clock(),
    );
    if (!saved) {
      throw new TwoFactorAlreadyEnabledError();
    }
    return {
      secret,
      otpauthUrl: this.codes.otpauthUrl({
        secret,
        issuer: await this.naming.displayName(),
        account: account.email,
      }),
    };
  }
}
