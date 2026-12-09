import type { RateLimiter } from '@pilo/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import { VERIFICATION_CODE_RESEND_SECONDS } from '../domain/identity.constants.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type { AccountRepository, Authenticator, CodeSentResult } from './identity.types.js';

// Sends a new code to an account waiting for verification (at most one per minute). For any
// other address it answers the same way without sending anything.
export class ResendVerificationCode {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(input: { email: string; clientIp: string }): Promise<CodeSentResult> {
    const email = normalizeEmail(input.email);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.codeResendPerIp, input.clientIp);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.codePerEmail, email);
    const account = await this.accounts.findByEmail(email);
    if (account && !account.emailVerified) {
      await this.authenticator.sendVerificationCode(email);
    }
    return { email, retryAfterSeconds: VERIFICATION_CODE_RESEND_SECONDS };
  }
}
