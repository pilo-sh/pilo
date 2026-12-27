import { eq, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type {
  OperatorNotificationCursor,
  OperatorNotificationCursorStore,
  OperatorNotificationPreferencesRepository,
} from '../application/notifications.types.js';
import type { OperatorNotificationEvent } from '../domain/notifications.types.js';
import { OperatorNotificationPreferences } from '../domain/operator-notification-preferences.js';
import {
  operatorNotificationCursors,
  operatorNotificationPreferences,
} from './notifications.schema.js';

export class PostgresOperatorNotificationPreferences implements OperatorNotificationPreferencesRepository {
  constructor(private readonly db: Database) {}

  async find(adminId: string): Promise<OperatorNotificationPreferences | null> {
    const [row] = await this.db
      .select()
      .from(operatorNotificationPreferences)
      .where(eq(operatorNotificationPreferences.adminId, adminId));
    return row
      ? OperatorNotificationPreferences.restore({
          adminId: row.adminId,
          events: row.events,
          updatedAt: row.updatedAt,
        })
      : null;
  }

  async save(preferences: OperatorNotificationPreferences): Promise<void> {
    const { adminId, events, updatedAt } = preferences.toState();
    await this.db
      .insert(operatorNotificationPreferences)
      .values({ adminId, events, updatedAt })
      .onConflictDoUpdate({
        target: [
          operatorNotificationPreferences.applicationId,
          operatorNotificationPreferences.adminId,
        ],
        set: { events, updatedAt },
      });
  }

  async subscribersOf(event: OperatorNotificationEvent): Promise<string[]> {
    const rows = await this.db
      .select({ adminId: operatorNotificationPreferences.adminId })
      .from(operatorNotificationPreferences)
      .where(sql`(${operatorNotificationPreferences.events} ->> ${event})::boolean is true`)
      .orderBy(operatorNotificationPreferences.adminId);
    return rows.map((row) => row.adminId);
  }
}

export class PostgresOperatorNotificationCursor implements OperatorNotificationCursorStore {
  constructor(private readonly db: Database) {}

  async get(): Promise<OperatorNotificationCursor | null> {
    const [row] = await this.db
      .select({
        occurredAt: operatorNotificationCursors.occurredAt,
        eventId: operatorNotificationCursors.eventId,
      })
      .from(operatorNotificationCursors);
    return row ?? null;
  }

  async save(cursor: OperatorNotificationCursor): Promise<void> {
    const values = { ...cursor, updatedAt: new Date() };
    await this.db
      .insert(operatorNotificationCursors)
      .values(values)
      .onConflictDoUpdate({ target: operatorNotificationCursors.applicationId, set: values });
  }
}
