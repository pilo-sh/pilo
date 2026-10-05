import { MAX_RULES_PER_VERSION, METER_KEY_PATTERN, RATE_MAX } from './usage.constants.js';
import type { Dimensions, PricingVersionState, RatingRule } from './usage.types.js';
import { UsageInvalidError } from './errors.js';
import { assertDimensions } from './dimensions.js';
import { toMicro } from './micro.js';

function matches(rule: RatingRule, meter: string, dimensions: Dimensions): boolean {
  return (
    rule.meter === meter &&
    Object.entries(rule.dimensions).every(([key, value]) => dimensions[key] === value)
  );
}

// Two rules can both apply to one event line when they share the meter and no dimension of
// theirs contradicts the other's.
function compatible(a: RatingRule, b: RatingRule): boolean {
  return (
    a.meter === b.meter &&
    Object.entries(a.dimensions).every(
      ([key, value]) => b.dimensions[key] === undefined || b.dimensions[key] === value,
    )
  );
}

function specificity(rule: RatingRule): number {
  return Object.keys(rule.dimensions).length;
}

// Converts usage into credits (a « rating rule »; « price » is money, in the catalog).
// Immutable once published; each event keeps the version it was rated with.
export class PricingVersion {
  private constructor(private readonly state: PricingVersionState) {}

  static publish(input: {
    number: number;
    rules: { meter: string; dimensions: Dimensions; rate: number; priority: number }[];
    knownMeters: Set<string>;
    now: Date;
  }): PricingVersion {
    if (input.rules.length > MAX_RULES_PER_VERSION) {
      throw new UsageInvalidError(`At most ${MAX_RULES_PER_VERSION} rules`);
    }
    const rules: RatingRule[] = input.rules.map((rule) => {
      if (!METER_KEY_PATTERN.test(rule.meter) || !input.knownMeters.has(rule.meter)) {
        throw new UsageInvalidError(`Unknown meter "${rule.meter}"`);
      }
      if (rule.rate < 0 || rule.rate > RATE_MAX) {
        throw new UsageInvalidError(`rate must be between 0 and ${RATE_MAX}`);
      }
      if (!Number.isInteger(rule.priority)) {
        throw new UsageInvalidError('priority is a whole number');
      }
      return {
        meter: rule.meter,
        dimensions: assertDimensions(rule.dimensions),
        rateMicro: toMicro(rule.rate, 'rate'),
        priority: rule.priority,
      };
    });
    // Deterministic resolution: an event line may never face two equally specific rules of
    // the same priority (docs/USAGE.md → Règles de tarif).
    for (const [index, a] of rules.entries()) {
      for (const b of rules.slice(index + 1)) {
        if (compatible(a, b) && specificity(a) === specificity(b) && a.priority === b.priority) {
          throw new UsageInvalidError(
            `Rules on "${a.meter}" ${JSON.stringify(a.dimensions)} and ${JSON.stringify(b.dimensions)} can apply to the same event with the same specificity and priority`,
          );
        }
      }
    }
    return new PricingVersion({ number: input.number, rules, publishedAt: input.now });
  }

  static restore(state: PricingVersionState): PricingVersion {
    return new PricingVersion(structuredClone(state));
  }

  // The rule for an event line: every dimension of the rule matches, then the most specific,
  // then the highest priority. null when none applies.
  rateFor(meter: string, dimensions: Dimensions): RatingRule | null {
    const candidates = this.state.rules.filter((rule) => matches(rule, meter, dimensions));
    return (
      candidates.toSorted(
        (a, b) => specificity(b) - specificity(a) || b.priority - a.priority,
      )[0] ?? null
    );
  }

  get number(): number {
    return this.state.number;
  }

  toState(): PricingVersionState {
    return structuredClone(this.state);
  }
}
