import { eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ProjectSettingsRepository } from '../application/projects.types.js';
import { ProjectSettings } from '../domain/project-settings.js';
import type { ProjectVisibility } from '../domain/projects.types.js';
import { PROJECT_SETTINGS_ROW_ID } from './projects.constants.js';
import { projectSettings } from './projects.schema.js';

export class PostgresProjectSettingsRepository implements ProjectSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<ProjectSettings> {
    const [row] = await this.db
      .select()
      .from(projectSettings)
      .where(eq(projectSettings.id, PROJECT_SETTINGS_ROW_ID));
    return row
      ? ProjectSettings.restore({
          defaultVisibility: row.defaultVisibility as ProjectVisibility,
          invitationUrlTemplate: row.invitationUrlTemplate,
          accessRequestUrlTemplate: row.accessRequestUrlTemplate,
          invitationsGrantAccess: row.invitationsGrantAccess,
          updatedAt: row.updatedAt,
        })
      : ProjectSettings.initial();
  }

  async save(settings: ProjectSettings): Promise<void> {
    const { updatedAt, ...state } = settings.toState();
    const values = { ...state, updatedAt: updatedAt ?? new Date() };
    await this.db
      .insert(projectSettings)
      .values({ id: PROJECT_SETTINGS_ROW_ID, ...values })
      .onConflictDoUpdate({
        target: [projectSettings.applicationId, projectSettings.id],
        set: values,
      });
  }
}
