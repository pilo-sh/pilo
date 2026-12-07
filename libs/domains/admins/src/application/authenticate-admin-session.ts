import type {
  AdminRepository,
  AdminSessionRepository,
  AuthenticatedAdmin,
  Clock,
  SecretTokens,
} from './admins.types.js';

// The admin a console session token stands for, or null: unknown, idle for too long, past its
// absolute expiry, or of an admin who no longer exists. An ended session is removed.
export class AuthenticateAdminSession {
  constructor(
    private readonly admins: AdminRepository,
    private readonly sessions: AdminSessionRepository,
    private readonly tokens: SecretTokens,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(sessionToken: string): Promise<AuthenticatedAdmin | null> {
    const tokenHash = this.tokens.digest(sessionToken);
    const session = await this.sessions.findByTokenHash(tokenHash);
    if (!session) {
      return null;
    }
    const now = this.clock();
    if (!session.isActive(now)) {
      await this.sessions.deleteByTokenHash(tokenHash);
      return null;
    }
    const admin = await this.admins.findById(session.adminId);
    if (!admin) {
      return null;
    }
    if (session.touch(now)) {
      await this.sessions.save(session);
    }
    const { id, email, name, role, passwordHash } = admin.toState();
    return {
      id,
      email,
      name,
      role,
      sessionId: session.id,
      sessionExpiresAt: session.expiresAt,
      csrfToken: this.tokens.csrfOf(sessionToken),
      passwordSignIn: passwordHash !== null,
    };
  }
}
