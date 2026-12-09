import type { RateLimiter } from '@pilo/rate-limit';
import { EmailChangeNotPendingError } from '../domain/errors.js';
import { VERIFICATION_CODE_RESEND_SECONDS } from '../domain/identity.constants.js';
import { claimPendingAddress } from './email-change.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type { AccountRepository, Authenticator, Clock, CodeSentResult } from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// Sends a new code to the address the account asks for (at most one per minute and per
// account): the previous code no longer works.
export class ResendEmailChangeCode {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { sessionToken: string; clientIp: string }): Promise<CodeSentResult> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.codeResendPerIp, input.clientIp);
    const email = account.pendingEmail;
    if (email === null) {
      throw new EmailChangeNotPendingError();
    }
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.emailChangeCodePerAccount, account.id);
    await claimPendingAddress(this.authenticator, this.accounts, account, email, this.clock);
    await this.authenticator.cancelEmailChange(account.email, email);
    await this.authenticator.startEmailChange(input.sessionToken, email);
    return { email, retryAfterSeconds: VERIFICATION_CODE_RESEND_SECONDS };
  }
}
