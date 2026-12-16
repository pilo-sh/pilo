import { and, count, desc, eq, ne, sql } from 'drizzle-orm';
import {
  type Database,
  uniqueViolationConstraint,
  withTenantContext,
  withoutApplication,
} from '@pilo/database';
import type {
  PresentedProviderConfiguration,
  ProviderConfigurationRepository,
  ProviderConfigurationUsage,
} from '../application/billing.types.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { BILLING_CONSTRAINTS, TENANT_SETTING_NAMES } from './billing.constants.js';
import {
  billingCheckouts,
  billingProviderConfigurations,
  billingSubscriptions,
} from './billing.schema.js';

export class PostgresProviderConfigurationRepository implements ProviderConfigurationRepository {
  constructor(private readonly db: Database) {}

  async active(): Promise<ProviderConfiguration | null> {
    const [row] = await this.db
      .select()
      .from(billingProviderConfigurations)
      .where(eq(billingProviderConfigurations.active, true));
    return row ? ProviderConfiguration.restore(withoutApplication(row)) : null;
  }

  async findById(id: string): Promise<ProviderConfiguration | null> {
    const [row] = await this.db
      .select()
      .from(billingProviderConfigurations)
      .where(eq(billingProviderConfigurations.id, id));
    return row ? ProviderConfiguration.restore(withoutApplication(row)) : null;
  }

  async findByKey(key: string): Promise<ProviderConfiguration | null> {
    const [row] = await this.db
      .select()
      .from(billingProviderConfigurations)
      .where(eq(billingProviderConfigurations.key, key));
    return row ? ProviderConfiguration.restore(withoutApplication(row)) : null;
  }

  async findPresented(key: string): Promise<PresentedProviderConfiguration[]> {
    // The setting is local to this transaction: it never shows these rows to another query.
    const rows = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config(${TENANT_SETTING_NAMES.presentedConfigurationKey}, ${key}, true)`,
      );
      return tx
        .select()
        .from(billingProviderConfigurations)
        .where(eq(billingProviderConfigurations.key, key));
    });
    return rows.map((row) => ({
      configuration: ProviderConfiguration.restore(withoutApplication(row)),
      applicationId: row.applicationId,
    }));
  }

  async activate(configuration: ProviderConfiguration, now: Date): Promise<'saved' | 'key_taken'> {
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(billingProviderConfigurations)
          .set({ active: false, deactivatedAt: now })
          .where(eq(billingProviderConfigurations.active, true));
        await tx.insert(billingProviderConfigurations).values(configuration.toState());
      });
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === BILLING_CONSTRAINTS.uniqueConfigurationKey) {
        return 'key_taken';
      }
      throw error;
    }
  }

  async list(): Promise<ProviderConfiguration[]> {
    const rows = await this.db
      .select()
      .from(billingProviderConfigurations)
      .orderBy(desc(billingProviderConfigurations.createdAt));
    return rows.map((row) => ProviderConfiguration.restore(withoutApplication(row)));
  }

  async save(configuration: ProviderConfiguration): Promise<void> {
    const {
      active,
      deactivatedAt,
      retiredAt,
      apiSecret,
      webhookSecret,
      taxHandling,
      priceTaxBehavior,
    } = configuration.toState();
    await this.db
      .update(billingProviderConfigurations)
      .set({
        active,
        deactivatedAt,
        retiredAt,
        apiSecret,
        webhookSecret,
        taxHandling,
        priceTaxBehavior,
      })
      .where(eq(billingProviderConfigurations.id, configuration.id));
  }

  // Across organizations: the relations of every customer of the configuration.
  async usage(id: string): Promise<ProviderConfigurationUsage> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const [subscriptions] = await tx
        .select({ value: count() })
        .from(billingSubscriptions)
        .where(
          and(
            eq(billingSubscriptions.providerConfigurationId, id),
            ne(billingSubscriptions.status, 'ENDED'),
          ),
        );
      const [checkouts] = await tx
        .select({ value: count() })
        .from(billingCheckouts)
        .where(
          and(
            eq(billingCheckouts.providerConfigurationId, id),
            eq(billingCheckouts.status, 'PENDING'),
          ),
        );
      return { subscriptions: subscriptions?.value ?? 0, checkouts: checkouts?.value ?? 0 };
    });
  }
}
