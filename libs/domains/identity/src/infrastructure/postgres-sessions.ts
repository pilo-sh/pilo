import { and, desc, eq, ne, type SQL } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ListedSession } from '../application/identity.types.js';
import {
  SESSION_REVOKED_EVENT_MAX_IDS,
  SESSION_REVOKED_EVENT_TYPE,
} from '../domain/identity.constants.js';
import type { SessionRevocationReason } from '../domain/identity.types.js';
import { storedSessionToken } from './hashed-session-tokens.js';
import { authSessions } from './identity.schema.js';
import type { IdentityEventWriter, IdentityOutboundEvent } from './identity.types.js';
import { sessionAssurance } from './session-assurance.js';

// Pilo ends sessions itself, never through Better Auth (ADR-028 § 6): the rows go and
// `session.revoked` is written in one transaction, so the application hears of every session
// that ended, and of none that did not.
export class PostgresSessions {
  constructor(
    private readonly db: Database,
    private readonly events: IdentityEventWriter,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async list(accountId: string): Promise<ListedSession[]> {
    const rows = await this.db
      .select()
      .from(authSessions)
      .where(eq(authSessions.userId, accountId))
      .orderBy(desc(authSessions.createdAt), desc(authSessions.id));
    return rows.map((row) => ({
      sessionId: row.id,
      accountId: row.userId,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      lastActiveAt: row.updatedAt,
      assurance: sessionAssurance(row, row.createdAt),
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
    }));
  }

  // The session of a token; the token is stored hashed (ADR-013 § 9).
  signOut(token: string): Promise<number> {
    return this.end(eq(authSessions.token, storedSessionToken(token)), 'sign_out');
  }

  revokeAll(accountId: string, reason: SessionRevocationReason): Promise<number> {
    return this.end(eq(authSessions.userId, accountId), reason);
  }

  revokeOthers(
    accountId: string,
    keptSessionId: string,
    reason: SessionRevocationReason,
  ): Promise<number> {
    return this.end(
      and(eq(authSessions.userId, accountId), ne(authSessions.id, keptSessionId)),
      reason,
    );
  }

  revokeOne(accountId: string, sessionId: string): Promise<number> {
    return this.end(
      and(eq(authSessions.userId, accountId), eq(authSessions.id, sessionId)),
      'revoked',
    );
  }

  private end(where: SQL | undefined, reason: SessionRevocationReason): Promise<number> {
    return this.db.transaction(async (tx) => {
      const ended = await tx
        .delete(authSessions)
        .where(where)
        .returning({ id: authSessions.id, accountId: authSessions.userId });
      const byAccount = new Map<string, string[]>();
      for (const { id, accountId } of ended) {
        byAccount.set(accountId, [...(byAccount.get(accountId) ?? []), id]);
      }
      const occurredAt = this.clock();
      const events: IdentityOutboundEvent[] = [];
      for (const [accountId, sessionIds] of byAccount) {
        for (let start = 0; start < sessionIds.length; start += SESSION_REVOKED_EVENT_MAX_IDS) {
          events.push({
            type: SESSION_REVOKED_EVENT_TYPE,
            data: {
              accountId,
              sessionIds: sessionIds.slice(start, start + SESSION_REVOKED_EVENT_MAX_IDS),
              reason,
              occurredAt: occurredAt.toISOString(),
            },
            occurredAt,
          });
        }
      }
      if (events.length > 0) {
        await this.events.record(tx, events);
      }
      return ended.length;
    });
  }
}
