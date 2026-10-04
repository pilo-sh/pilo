import type { RateLimiter } from '@pilo-platform/rate-limit';
import { assertLocale, normalizeEmail, normalizeFirstName } from '../domain/account.js';
import { AccountAlreadyExistsError } from '../domain/errors.js';
import { VERIFICATION_CODE_RESEND_SECONDS } from '../domain/identity.constants.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import type {
  AccountRepository,
  Authenticator,
  CodeSentResult,
  IdentitySettingsRepository,
  SignUpInput,
} from './identity.types.js';

// Creates the account (email not verified yet) and emails a 6-digit code. Signing up again
// before verifying replaces the abandoned attempt (new password, new first name).
export class SignUp {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly settings: IdentitySettingsRepository,
    private readonly rateLimiter: RateLimiter,
  ) {}

  async execute(input: SignUpInput): Promise<CodeSentResult> {
    const email = normalizeEmail(input.email);
    const firstName = normalizeFirstName(input.firstName);
    const locale = assertLocale(input.locale);
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.signUpPerIp, input.clientIp);

    const existing = await this.accounts.findByEmail(email);
    if (existing?.emailVerified) {
      throw new AccountAlreadyExistsError();
    }
    await this.rateLimiter.consume(IDENTITY_RATE_LIMITS.codePerEmail, email);
    if (existing) {
      await this.accounts.deleteUnverified(existing.id);
    }
    const { signUpAccess } = await this.settings.get();
    await this.authenticator.createUnverifiedAccount({
      email,
      password: input.password,
      firstName,
      locale,
      access: signUpAccess,
    });
    return { email, retryAfterSeconds: VERIFICATION_CODE_RESEND_SECONDS };
  }
}
