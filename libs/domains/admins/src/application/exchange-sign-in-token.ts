import type { RateLimiter } from '@pilo/rate-limit';
import { AdminCredentialsInvalidError } from '../domain/errors.js';
import { ADMIN_RATE_LIMITS } from './admins.constants.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  AdminSignInTokenStore,
  Clock,
  ExchangeSignInTokenInput,
  OpenedAdminSession,
  SecretTokens,
} from './admins.types.js';
import { openAdminSession } from './open-admin-session.js';

// The console exchanges the one-time token an operator opened for a person
// (OpenPrincipalSession, ADR-022 § 4) for their console session. The token is spent at once, whatever
// follows; an unknown, spent or expired one gets the sign-in's answer.
export class ExchangeSignInToken {
  constructor(
    private readonly signInTokens: AdminSignInTokenStore,
    private readonly admins: AdminRepository,
    private readonly sessions: AdminSessionRepository,
    private readonly tokens: SecretTokens,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ExchangeSignInTokenInput): Promise<OpenedAdminSession> {
    await this.rateLimiter.consume(ADMIN_RATE_LIMITS.signInTokenPerIp, input.clientIp);
    const now = this.clock();
    const adminId = await this.signInTokens.consume(this.tokens.digest(input.token), now);
    const admin = adminId === null ? null : await this.admins.findById(adminId);
    if (!admin) {
      throw new AdminCredentialsInvalidError();
    }
    admin.recordSignIn(now);
    if (!(await this.admins.recordSignIn(admin))) {
      throw new AdminCredentialsInvalidError();
    }
    return openAdminSession(this.sessions, this.tokens, admin, now);
  }
}
