import { eq, sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ImageContentType } from '@pilo/images';
import type { AccountAvatarStore, StoredAvatar } from '../application/identity.types.js';
import { PRESENTED_AVATAR_SETTING } from './identity.constants.js';
import { accountAvatars } from './identity.schema.js';

// Uploaded avatars in PostgreSQL (ADR-027 § 1): one row per account, in its application.
export class PostgresAccountAvatarStore implements AccountAvatarStore {
  constructor(private readonly db: Database) {}

  async replace(accountId: string, avatar: StoredAvatar): Promise<void> {
    await this.db
      .insert(accountAvatars)
      .values({ ...avatar, accountId })
      .onConflictDoUpdate({ target: accountAvatars.accountId, set: avatar });
  }

  async remove(accountId: string): Promise<void> {
    await this.db.delete(accountAvatars).where(eq(accountAvatars.accountId, accountId));
  }

  async findPresented(avatarId: string): Promise<StoredAvatar | null> {
    // The setting is local to this transaction: it never shows the row to another query.
    const [row] = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config(${PRESENTED_AVATAR_SETTING}, ${avatarId}, true)`);
      return tx.select().from(accountAvatars).where(eq(accountAvatars.id, avatarId));
    });
    return row
      ? {
          id: row.id,
          contentType: row.contentType as ImageContentType,
          bytes: row.bytes,
          digest: row.digest,
          createdAt: row.createdAt,
        }
      : null;
  }
}
