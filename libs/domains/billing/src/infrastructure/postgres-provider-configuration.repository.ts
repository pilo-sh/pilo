import { eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { ProviderConfigurationRepository } from '../application/billing.types.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { billingProviderConfigurations } from './billing.schema.js';

export class PostgresProviderConfigurationRepository implements ProviderConfigurationRepository {
  constructor(private readonly db: Database) {}

  async active(): Promise<ProviderConfiguration | null> {
    const [row] = await this.db
      .select()
      .from(billingProviderConfigurations)
      .where(eq(billingProviderConfigurations.active, true));
    return row ? ProviderConfiguration.restore(row) : null;
  }

  async findById(id: string): Promise<ProviderConfiguration | null> {
    const [row] = await this.db
      .select()
      .from(billingProviderConfigurations)
      .where(eq(billingProviderConfigurations.id, id));
    return row ? ProviderConfiguration.restore(row) : null;
  }

  async activate(configuration: ProviderConfiguration, now: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(billingProviderConfigurations)
        .set({ active: false, deactivatedAt: now })
        .where(eq(billingProviderConfigurations.active, true));
      await tx.insert(billingProviderConfigurations).values(configuration.toState());
    });
  }
}
