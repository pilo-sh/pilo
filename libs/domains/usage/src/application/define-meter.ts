import { MeterKeyTakenError } from '../domain/errors.js';
import { Meter } from '../domain/meter.js';
import type { Clock, MeterRepository } from './usage.types.js';

export class DefineMeter {
  constructor(
    private readonly meters: MeterRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { key: string; unit: string; description?: string | null }): Promise<Meter> {
    const meter = Meter.define({
      ...input,
      description: input.description ?? null,
      now: this.clock(),
    });
    if ((await this.meters.insert(meter)) === 'key_taken') {
      throw new MeterKeyTakenError();
    }
    return meter;
  }
}
