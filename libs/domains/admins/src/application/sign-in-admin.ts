import type { RateLimiter } from '@pilo/rate-limit';
import { normalizeAdminEmail } from '../domain/admin.js';
import { ADMIN_PASSWORD_MAX_LENGTH } from '../domain/admins.constants.js';
import { AdminCredentialsInvalidError } from '../domain/errors.js';
import { ADMIN_RATE_LIMITS } from './admins.constants.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  Clock,
  OpenedAdminSession,
  PasswordHasher,
  SecretTokens,
  SignInInput,
} from './admins.types.js';
import { openAdminSession } from './open-admin-session.js';

// An admin signs in to the console with their email and password. An unknown email and a wrong
// password take the same time and give the same answer.
export class SignInAdmin {
  constructor(
    private readonly admins: AdminRepository,
    private readonly sessions: AdminSessionRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: SecretTokens,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SignInInput): Promise<OpenedAdminSession> {
    const email = normalizeAdminEmail(input.email);
    await this.rateLimiter.consume(ADMIN_RATE_LIMITS.signInPerIp, input.clientIp);
    await this.rateLimiter.consume(ADMIN_RATE_LIMITS.signInPerEmail, email);
    if (input.password.length > ADMIN_PASSWORD_MAX_LENGTH) {
      throw new AdminCredentialsInvalidError();
    }
    const admin = await this.admins.findByEmail(email);
    // An admin without a password (managed by the cloud operator, #325) never signs in with one.
    if (!admin || admin.passwordHash === null) {
      await this.passwords.verifyNothing(input.password);
      throw new AdminCredentialsInvalidError();
    }
    if (!(await this.passwords.verify(input.password, admin.passwordHash))) {
      throw new AdminCredentialsInvalidError();
    }
    const now = this.clock();
    admin.recordSignIn(now);
    // The password changed since it was checked: the old one opens nothing (#497).
    if (!(await this.admins.recordSignIn(admin, admin.passwordHash))) {
      throw new AdminCredentialsInvalidError();
    }
    return openAdminSession(this.sessions, this.tokens, admin, now);
  }
}
