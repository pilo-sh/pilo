import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { OrganizationSettingsRepository } from '../application/organizations.types.js';
import { OrganizationSettings } from '../domain/organization-settings.js';
import { ORGANIZATION_SETTINGS_ROW_ID } from './organizations.constants.js';
import { organizationSettings } from './organizations.schema.js';

export class PostgresOrganizationSettingsRepository implements OrganizationSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<OrganizationSettings> {
    const [row] = await this.db
      .select()
      .from(organizationSettings)
      .where(eq(organizationSettings.id, ORGANIZATION_SETTINGS_ROW_ID));
    return row
      ? OrganizationSettings.restore({
          autoCreateOrganization: row.autoCreateOrganization,
          personalOrganizationEnabled: row.personalOrganizationEnabled,
          ensurePersonalOrganization: row.ensurePersonalOrganization,
          teamOrganizationsEnabled: row.teamOrganizationsEnabled,
          defaultOrganizationName: row.defaultOrganizationName,
          invitationUrlTemplate: row.invitationUrlTemplate,
          accessRequestUrlTemplate: row.accessRequestUrlTemplate,
          invitationsGrantAccess: row.invitationsGrantAccess,
          updatedAt: row.updatedAt,
        })
      : OrganizationSettings.initial();
  }

  async save(settings: OrganizationSettings): Promise<void> {
    const { updatedAt, ...state } = settings.toState();
    const values = { ...state, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(organizationSettings)
      .values({ id: ORGANIZATION_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [organizationSettings.applicationId, organizationSettings.id],
        set: values,
      });
  }
}
