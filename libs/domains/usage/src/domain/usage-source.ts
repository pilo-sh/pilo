import { NAME_MAX_LENGTH, SOURCE_KEY_PATTERN } from './usage.constants.js';
import type { UsageSourceState } from './usage.types.js';
import { UsageInvalidError } from './errors.js';

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > NAME_MAX_LENGTH) {
    throw new UsageInvalidError(
      `displayName must contain between 1 and ${NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// The stable identity of a system allowed to report usage (e.g. a product backend). Event ids
// are unique per source; rotating API keys does not change the source.
export class UsageSource {
  private constructor(private state: UsageSourceState) {}

  static register(input: { key: string; displayName: string; now: Date }): UsageSource {
    if (!SOURCE_KEY_PATTERN.test(input.key)) {
      throw new UsageInvalidError(
        'key must contain lowercase letters, digits, `_`, `.` or `-` (50 at most)',
      );
    }
    return new UsageSource({
      key: input.key,
      displayName: normalizeName(input.displayName),
      active: true,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: UsageSourceState): UsageSource {
    return new UsageSource({ ...state });
  }

  change(input: { displayName?: string; active?: boolean }, now: Date): void {
    this.state = {
      ...this.state,
      displayName:
        input.displayName === undefined ? this.state.displayName : normalizeName(input.displayName),
      active: input.active ?? this.state.active,
      updatedAt: now,
    };
  }

  get key(): string {
    return this.state.key;
  }

  get active(): boolean {
    return this.state.active;
  }

  toState(): UsageSourceState {
    return { ...this.state };
  }
}
