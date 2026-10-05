import type { ProjectSettingsState, ProjectVisibility } from './projects.types.js';

// Project settings of the instance, managed through the admin API.
export class ProjectSettings {
  private constructor(private state: ProjectSettingsState) {}

  static initial(): ProjectSettings {
    return new ProjectSettings({ defaultVisibility: 'organization', updatedAt: null });
  }

  static restore(state: ProjectSettingsState): ProjectSettings {
    return new ProjectSettings({ ...state });
  }

  change(input: { defaultVisibility: ProjectVisibility }, now: Date): void {
    this.state = { defaultVisibility: input.defaultVisibility, updatedAt: now };
  }

  get defaultVisibility(): ProjectVisibility {
    return this.state.defaultVisibility;
  }

  toState(): ProjectSettingsState {
    return { ...this.state };
  }
}
