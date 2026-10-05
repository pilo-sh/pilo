import { DESCRIPTION_MAX_LENGTH, METER_KEY_PATTERN, UNIT_MAX_LENGTH } from './usage.constants.js';
import type { MeterState } from './usage.types.js';
import { UsageInvalidError } from './errors.js';

function normalizeDescription(description: string | null): string | null {
  const trimmed = description?.trim() ?? '';
  if (trimmed.length > DESCRIPTION_MAX_LENGTH) {
    throw new UsageInvalidError(
      `description must contain at most ${DESCRIPTION_MAX_LENGTH} characters`,
    );
  }
  return trimmed.length > 0 ? trimmed : null;
}

// A technical dimension the instance measures (llm.input_tokens, sandbox.seconds…). It
// implies no credits: converting it is a rating rule's job.
export class Meter {
  private constructor(private state: MeterState) {}

  static define(input: {
    key: string;
    unit: string;
    description: string | null;
    now: Date;
  }): Meter {
    if (!METER_KEY_PATTERN.test(input.key)) {
      throw new UsageInvalidError(
        'key must contain lowercase letters, digits, `_`, `.` or `-` (64 at most)',
      );
    }
    const unit = input.unit.trim();
    if (unit.length === 0 || unit.length > UNIT_MAX_LENGTH) {
      throw new UsageInvalidError(`unit must contain between 1 and ${UNIT_MAX_LENGTH} characters`);
    }
    return new Meter({
      key: input.key,
      unit,
      description: normalizeDescription(input.description),
      active: true,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: MeterState): Meter {
    return new Meter({ ...state });
  }

  change(input: { description?: string | null; active?: boolean }, now: Date): void {
    this.state = {
      ...this.state,
      description:
        input.description === undefined
          ? this.state.description
          : normalizeDescription(input.description),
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

  toState(): MeterState {
    return { ...this.state };
  }
}
