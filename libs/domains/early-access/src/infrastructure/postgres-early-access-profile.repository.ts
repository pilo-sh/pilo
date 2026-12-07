import { withoutApplication } from '@pilo/database';
import { asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { EarlyAccessProfileRepository } from '../application/early-access.types.js';
import { EarlyAccessProfile } from '../domain/early-access-profile.js';
import { earlyAccessProfiles } from './early-access.schema.js';

export class PostgresEarlyAccessProfileRepository implements EarlyAccessProfileRepository {
  constructor(private readonly db: Database) {}

  async exists(code: string): Promise<boolean> {
    const rows = await this.db
      .select({ code: earlyAccessProfiles.code })
      .from(earlyAccessProfiles)
      .where(eq(earlyAccessProfiles.code, code));
    return rows.length > 0;
  }

  async list(): Promise<EarlyAccessProfile[]> {
    const rows = await this.db
      .select()
      .from(earlyAccessProfiles)
      .orderBy(asc(earlyAccessProfiles.code));
    return rows.map((row) => EarlyAccessProfile.restore(withoutApplication(row)));
  }

  async insert(profile: EarlyAccessProfile): Promise<boolean> {
    const inserted = await this.db
      .insert(earlyAccessProfiles)
      .values(profile.toState())
      .onConflictDoNothing()
      .returning({ code: earlyAccessProfiles.code });
    return inserted.length > 0;
  }

  async delete(code: string): Promise<boolean> {
    const deleted = await this.db
      .delete(earlyAccessProfiles)
      .where(eq(earlyAccessProfiles.code, code))
      .returning({ code: earlyAccessProfiles.code });
    return deleted.length > 0;
  }
}
