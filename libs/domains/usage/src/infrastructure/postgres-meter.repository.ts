import { asc, eq, sql } from 'drizzle-orm';
import { type Database, withTenantContext } from '@pilo/database';
import type { MeterActivity, MeterRepository } from '../application/usage.types.js';
import type { Meter } from '../domain/meter.js';
import { toMeter } from './usage.mapping.js';
import { usageDailyAggregates, usageMeters } from './usage.schema.js';

export class PostgresMeterRepository implements MeterRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<Meter[]> {
    return (await this.db.select().from(usageMeters).orderBy(asc(usageMeters.key))).map(toMeter);
  }

  // Reads every organization's aggregates: an admin view of the instance.
  activity(sinceDay: string): Promise<MeterActivity[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const recent = sql`${usageDailyAggregates.day} >= ${sinceDay}`;
      const rows = await tx
        .select({
          meter: usageDailyAggregates.meter,
          lines: sql<string>`coalesce(sum(${usageDailyAggregates.lines}) filter (where ${recent}), 0)`,
          quantityMicro: sql<string>`coalesce(sum(${usageDailyAggregates.quantityMicro}) filter (where ${recent}), 0)`,
          lastDay: sql<string>`max(${usageDailyAggregates.day})`,
        })
        .from(usageDailyAggregates)
        .groupBy(usageDailyAggregates.meter);
      return rows.map((row) => ({
        meter: row.meter,
        lines: Number(row.lines),
        quantityMicro: Number(row.quantityMicro),
        lastDay: row.lastDay,
      }));
    });
  }

  async findByKey(key: string): Promise<Meter | null> {
    const [row] = await this.db.select().from(usageMeters).where(eq(usageMeters.key, key));
    return row ? toMeter(row) : null;
  }

  async insert(meter: Meter): Promise<'saved' | 'key_taken'> {
    const inserted = await this.db
      .insert(usageMeters)
      .values(meter.toState())
      .onConflictDoNothing()
      .returning({ key: usageMeters.key });
    return inserted.length > 0 ? 'saved' : 'key_taken';
  }

  async save(meter: Meter): Promise<void> {
    const { key, ...state } = meter.toState();
    await this.db.update(usageMeters).set(state).where(eq(usageMeters.key, key));
  }
}
