import { MeterNotFoundError } from '../domain/errors.js';
import type { Meter } from '../domain/meter.js';
import type { Clock, MeterRepository } from './usage.types.js';

// A meter is never deleted (events reference it): it can be deactivated.
export class UpdateMeter {
  constructor(
    private readonly meters: MeterRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    meterKey: string;
    description?: string | null;
    active?: boolean;
  }): Promise<Meter> {
    const meter = await this.meters.findByKey(input.meterKey);
    if (!meter) {
      throw new MeterNotFoundError();
    }
    meter.change(input, this.clock());
    await this.meters.save(meter);
    return meter;
  }
}
