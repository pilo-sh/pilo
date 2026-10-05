import { UsageInvalidError } from '../domain/errors.js';
import { PricingVersion } from '../domain/pricing-version.js';
import type {
  Clock,
  MeterRepository,
  PricingRuleInput,
  PricingVersionRepository,
} from './usage.types.js';

// Publishes the next pricing version, in force for events recorded from now on. Ambiguous
// rules are refused (docs/USAGE.md → Règles de tarif).
export class PublishPricingVersion {
  constructor(
    private readonly versions: PricingVersionRepository,
    private readonly meters: MeterRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { rules: PricingRuleInput[] }): Promise<PricingVersion> {
    const knownMeters = new Set((await this.meters.list()).map((meter) => meter.key));
    const current = await this.versions.current();
    const version = PricingVersion.publish({
      number: (current?.number ?? 0) + 1,
      rules: input.rules,
      knownMeters,
      now: this.clock(),
    });
    if (!(await this.versions.insert(version))) {
      throw new UsageInvalidError('Another pricing version was published at the same time: retry');
    }
    return version;
  }
}
