import type { Meter } from '../domain/meter.js';
import type { MeterRepository } from './usage.types.js';

export class ListMeters {
  constructor(private readonly meters: MeterRepository) {}

  execute(): Promise<Meter[]> {
    return this.meters.list();
  }
}
