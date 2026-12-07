import { withoutApplication } from '@pilo/database';
import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { BillingSettingsRepository } from '../application/billing.types.js';
import { BillingSettings } from '../domain/billing-settings.js';
import { BILLING_SETTINGS_ROW_ID } from './billing.constants.js';
import { billingSettings } from './billing.schema.js';

export class PostgresBillingSettingsRepository implements BillingSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<BillingSettings> {
    const [row] = await this.db
      .select()
      .from(billingSettings)
      .where(eq(billingSettings.id, BILLING_SETTINGS_ROW_ID));
    if (!row) {
      return BillingSettings.initial();
    }
    const { id: _id, onGraceExpired: _unused, ...state } = withoutApplication(row);
    return BillingSettings.restore(state);
  }

  async save(settings: BillingSettings): Promise<void> {
    const { updatedAt, ...state } = settings.toState();
    const values = { ...state, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(billingSettings)
      .values({ id: BILLING_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [billingSettings.applicationId, billingSettings.id],
        set: values,
      });
  }
}
