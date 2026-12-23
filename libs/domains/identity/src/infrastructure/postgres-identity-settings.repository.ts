import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { IdentitySettingsRepository } from '../application/identity.types.js';
import { IdentitySettings } from '../domain/identity-settings.js';
import { ACCESS_LEVELS } from '../domain/identity.constants.js';
import type { AccessLevel } from '../domain/identity.types.js';
import { IDENTITY_SETTINGS_ROW_ID } from './identity.constants.js';
import { identitySettings } from './identity.schema.js';

export class PostgresIdentitySettingsRepository implements IdentitySettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<IdentitySettings> {
    const [row] = await this.db
      .select()
      .from(identitySettings)
      .where(eq(identitySettings.id, IDENTITY_SETTINGS_ROW_ID));
    if (!row || !(ACCESS_LEVELS as readonly string[]).includes(row.signUpAccess)) {
      return IdentitySettings.initial();
    }
    return IdentitySettings.restore({
      signUpAccess: row.signUpAccess as AccessLevel,
      passwordResetUrlTemplate: row.passwordResetUrlTemplate,
      sessions: {
        idleDays: row.sessionIdleDays,
        maxDays: row.sessionMaxDays,
        extendAfterHours: row.sessionExtendAfterHours,
      },
      updatedAt: row.updatedAt,
    });
  }

  async save(settings: IdentitySettings): Promise<void> {
    const { signUpAccess, passwordResetUrlTemplate, sessions, updatedAt } = settings.toState();
    const values = {
      signUpAccess,
      passwordResetUrlTemplate,
      sessionIdleDays: sessions.idleDays,
      sessionMaxDays: sessions.maxDays,
      sessionExtendAfterHours: sessions.extendAfterHours,
      updatedAt: updatedAt ?? new Date(),
    };
    await this.db
      .insert(identitySettings)
      .values({ id: IDENTITY_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [identitySettings.applicationId, identitySettings.id],
        set: values,
      });
  }
}
