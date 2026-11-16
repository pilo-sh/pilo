import { and, eq, ne } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { AdminSessionRepository } from '../application/admins.types.js';
import type { AdminSession } from '../domain/admin-session.js';
import { toAdminSession } from './admin-rows.js';
import { adminSessions } from './admins.schema.js';

export class PostgresAdminSessionRepository implements AdminSessionRepository {
  constructor(private readonly db: Database) {}

  async create(session: AdminSession): Promise<void> {
    await this.db.insert(adminSessions).values(session.toState());
  }

  async findByTokenHash(tokenHash: string): Promise<AdminSession | null> {
    const [row] = await this.db
      .select()
      .from(adminSessions)
      .where(eq(adminSessions.tokenHash, tokenHash));
    return row ? toAdminSession(row) : null;
  }

  async save(session: AdminSession): Promise<void> {
    const { id, lastSeenAt } = session.toState();
    await this.db.update(adminSessions).set({ lastSeenAt }).where(eq(adminSessions.id, id));
  }

  async deleteByTokenHash(tokenHash: string): Promise<void> {
    await this.db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
  }

  async deleteForAdmin(adminId: string, exceptSessionId?: string): Promise<void> {
    await this.db
      .delete(adminSessions)
      .where(
        exceptSessionId === undefined
          ? eq(adminSessions.adminId, adminId)
          : and(eq(adminSessions.adminId, adminId), ne(adminSessions.id, exceptSessionId)),
      );
  }
}
