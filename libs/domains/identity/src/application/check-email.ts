import type { RateLimiter } from '@pilo-platform/rate-limit';
import { normalizeEmail } from '../domain/account.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type { AccountRepository, EmailCheckResult } from './identity.types.js';

// « Email first »: tells the front whether to ask for a password or to start a sign-up. It
// reveals whether an account exists (a product choice, like most email-first flows), so it is
// rate limited per visitor IP.
export class CheckEmail {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(input: { email: string; clientIp: string }): Promise<EmailCheckResult> {
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.emailCheckPerIp, input.clientIp);
    const account = await this.accounts.findByEmail(normalizeEmail(input.email));
    if (!account) {
      return { exists: false, emailVerified: false, methods: [] };
    }
    return {
      exists: true,
      emailVerified: account.emailVerified,
      methods: await this.accounts.signInMethods(account.id),
    };
  }
}
