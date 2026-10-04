import type { RateLimiter } from '@pilo-platform/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import { PasswordResetNotConfiguredError } from '../domain/errors.js';
import { VERIFICATION_CODE_RESEND_SECONDS } from '../domain/identity.constants.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  CodeSentResult,
  IdentitySettingsRepository,
} from './identity.types.js';

// Emails a reset link to a verified account. The answer is the same for any address, so it
// never tells whether an account exists.
export class RequestPasswordReset {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly settings: IdentitySettingsRepository,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(input: { email: string; clientIp: string }): Promise<CodeSentResult> {
    const email = normalizeEmail(input.email);
    if (!(await this.settings.get()).passwordResetEnabled) {
      throw new PasswordResetNotConfiguredError();
    }
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.passwordResetPerIp, input.clientIp);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.passwordResetPerEmail, email);
    const account = await this.accounts.findByEmail(email);
    if (account?.emailVerified) {
      await this.authenticator.requestPasswordReset(email);
    }
    return { email, retryAfterSeconds: VERIFICATION_CODE_RESEND_SECONDS };
  }
}
