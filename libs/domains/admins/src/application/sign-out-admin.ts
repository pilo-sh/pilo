import type { AdminSessionRepository, SecretTokens } from './admins.types.js';

// Ends a console session: its token stops working at once.
export class SignOutAdmin {
  constructor(
    private readonly sessions: AdminSessionRepository,
    private readonly tokens: SecretTokens,
  ) {}

  async execute(sessionToken: string): Promise<void> {
    await this.sessions.deleteByTokenHash(this.tokens.digest(sessionToken));
  }
}
