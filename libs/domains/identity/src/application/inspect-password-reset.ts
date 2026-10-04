import type { RateLimiter } from '@pilo-platform/rate-limit';
import { ResetTokenInvalidError } from '../domain/errors.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  Clock,
  PasswordResetInspection,
} from './identity.types.js';

// Lets the front tell a valid link from an expired or used one before asking for a password.
export class InspectPasswordReset {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { token: string; clientIp: string }): Promise<PasswordResetInspection> {
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.resetTokenPerIp, input.clientIp);
    const reset = await this.authenticator.findPasswordReset(input.token);
    const account =
      reset && reset.expiresAt > this.clock()
        ? await this.accounts.findById(reset.accountId)
        : null;
    if (!reset || !account) {
      throw new ResetTokenInvalidError();
    }
    return { email: account.email, expiresAt: reset.expiresAt };
  }
}
