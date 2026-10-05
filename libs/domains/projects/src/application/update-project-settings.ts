import type { ProjectSettings } from '../domain/project-settings.js';
import type { ProjectVisibility } from '../domain/projects.types.js';
import type { Clock, ProjectSettingsRepository } from './projects.types.js';

export class UpdateProjectSettings {
  constructor(
    private readonly settings: ProjectSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { defaultVisibility: ProjectVisibility }): Promise<ProjectSettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
