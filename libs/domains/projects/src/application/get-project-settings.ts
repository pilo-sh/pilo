import type { ProjectSettings } from '../domain/project-settings.js';
import type { ProjectSettingsRepository } from './projects.types.js';

export class GetProjectSettings {
  constructor(private readonly settings: ProjectSettingsRepository) {}

  execute(): Promise<ProjectSettings> {
    return this.settings.get();
  }
}
