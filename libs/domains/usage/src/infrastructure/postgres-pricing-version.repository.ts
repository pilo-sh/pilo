import { asc, desc } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { PricingVersionRepository } from '../application/usage.types.js';
import type { PricingVersion } from '../domain/pricing-version.js';
import { toPricingVersion } from './usage.mapping.js';
import { usagePricingVersions } from './usage.schema.js';

export class PostgresPricingVersionRepository implements PricingVersionRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<PricingVersion[]> {
    const rows = await this.db
      .select()
      .from(usagePricingVersions)
      .orderBy(asc(usagePricingVersions.number));
    return rows.map(toPricingVersion);
  }

  async current(): Promise<PricingVersion | null> {
    const [row] = await this.db
      .select()
      .from(usagePricingVersions)
      .orderBy(desc(usagePricingVersions.number))
      .limit(1);
    return row ? toPricingVersion(row) : null;
  }

  async insert(version: PricingVersion): Promise<boolean> {
    const inserted = await this.db
      .insert(usagePricingVersions)
      .values(version.toState())
      .onConflictDoNothing()
      .returning({ number: usagePricingVersions.number });
    return inserted.length > 0;
  }
}
