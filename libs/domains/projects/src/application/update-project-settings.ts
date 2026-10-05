import type { ProjectSettings } from '../domain/project-settings.js';
import type {
  Clock,
  ProjectSettingsRepository,
  UpdateProjectSettingsInput,
} from './projects.types.js';

// Fields left out keep their value.
export class UpdateProjectSettings {
  constructor(
    private readonly settings: ProjectSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateProjectSettingsInput): Promise<ProjectSettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
