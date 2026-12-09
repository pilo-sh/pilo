import { SIGN_IN_TOKEN_LIFETIME_MS } from '../domain/admins.constants.js';
import { PrincipalNotFoundError } from '../domain/errors.js';
import { assertExternalId } from '../domain/principal.js';
import type {
  AdminSignInTokenStore,
  Clock,
  OpenedPrincipalSession,
  PrincipalRoster,
  SecretTokens,
} from './admins.types.js';

// An operator, having authenticated a person itself, opens a console sign-in for them (ADR-022
// § 4): a one-time token, valid a minute, that the console exchanges for the person's session
// (ExchangeSignInToken). Refused for somebody who administers no application.
export class OpenPrincipalSession {
  constructor(
    private readonly roster: PrincipalRoster,
    private readonly signInTokens: AdminSignInTokenStore,
    private readonly tokens: SecretTokens,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(externalId: string): Promise<OpenedPrincipalSession> {
    assertExternalId(externalId);
    const principal = await this.roster.find(externalId);
    if (!principal || principal.applications.length === 0) {
      throw new PrincipalNotFoundError();
    }
    const now = this.clock();
    const token = this.tokens.generate();
    const expiresAt = new Date(now.getTime() + SIGN_IN_TOKEN_LIFETIME_MS);
    await this.signInTokens.issue({
      tokenHash: this.tokens.digest(token),
      adminId: principal.adminId,
      now,
      expiresAt,
    });
    return { adminId: principal.adminId, token, expiresAt };
  }
}
