import { DEFAULT_UNIT_NAME, UNIT_NAME_MAX_LENGTH } from './usage.constants.js';
import type { UsageSettingsState } from './usage.types.js';
import { UsageInvalidError } from './errors.js';

// Usage settings of the instance: the name of its commercial unit (e.g. « Acme Token »).
export class UsageSettings {
  private constructor(private state: UsageSettingsState) {}

  static initial(): UsageSettings {
    return new UsageSettings({ unitName: DEFAULT_UNIT_NAME, updatedAt: null });
  }

  static restore(state: UsageSettingsState): UsageSettings {
    return new UsageSettings({ ...state });
  }

  change(input: { unitName: string }, now: Date): void {
    const unitName = input.unitName.trim();
    if (unitName.length === 0 || unitName.length > UNIT_NAME_MAX_LENGTH) {
      throw new UsageInvalidError(
        `unitName must contain between 1 and ${UNIT_NAME_MAX_LENGTH} characters`,
      );
    }
    this.state = { unitName, updatedAt: now };
  }

  get unitName(): string {
    return this.state.unitName;
  }

  toState(): UsageSettingsState {
    return { ...this.state };
  }
}
