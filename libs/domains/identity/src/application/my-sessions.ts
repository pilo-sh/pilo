import { SessionNotFoundError } from '../domain/errors.js';
import { approximateAddress, sessionDevice } from '../domain/session-client.js';
import { sessionEndsAt, sessionIsOver } from '../domain/session-lifetime.js';
import type {
  AccountRepository,
  Authenticator,
  Clock,
  IdentitySettingsRepository,
  MySessionView,
  RevokeMySessionInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The person's own sessions (ADR-028 § 4): the open ones, the one in use marked, each ended on
// its own or all but the one in use. The account is the session's, never the request's.
export class MySessions {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly settings: IdentitySettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async list(input: { sessionToken: string }): Promise<MySessionView[]> {
    const { session, account } = await this.resolve(input.sessionToken);
    const { sessions: lifetimes } = await this.settings.get();
    const now = this.clock();
    return (await this.authenticator.listSessions(account.id))
      .filter((listed) => listed.expiresAt > now && !sessionIsOver(listed, lifetimes, now))
      .map((listed) => {
        const end = sessionEndsAt(listed, lifetimes);
        return {
          id: listed.sessionId,
          current: listed.sessionId === session.sessionId,
          createdAt: listed.createdAt,
          lastActiveAt: listed.lastActiveAt,
          expiresAt: end < listed.expiresAt ? end : listed.expiresAt,
          mfa: listed.assurance.twoFactorAt !== null,
          approximateAddress: approximateAddress(listed.ipAddress),
          device: sessionDevice(listed.userAgent),
        };
      });
  }

  async revoke(input: RevokeMySessionInput): Promise<void> {
    const { account } = await this.resolve(input.sessionToken);
    if (!(await this.authenticator.revokeSession(account.id, input.sessionId))) {
      throw new SessionNotFoundError();
    }
  }

  async revokeOthers(input: { sessionToken: string }): Promise<void> {
    const { session, account } = await this.resolve(input.sessionToken);
    await this.authenticator.revokeOtherSessions(account.id, session.sessionId, 'revoked');
  }

  private resolve(sessionToken: string) {
    return resolveSession(this.authenticator, this.accounts, sessionToken);
  }
}
