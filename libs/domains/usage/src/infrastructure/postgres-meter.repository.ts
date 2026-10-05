import { asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { MeterRepository } from '../application/usage.types.js';
import type { Meter } from '../domain/meter.js';
import { toMeter } from './usage.mapping.js';
import { usageMeters } from './usage.schema.js';

export class PostgresMeterRepository implements MeterRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<Meter[]> {
    return (await this.db.select().from(usageMeters).orderBy(asc(usageMeters.key))).map(toMeter);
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
