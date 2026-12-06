import { DAY_IN_MS, METER_ACTIVITY_DAYS } from './usage.constants.js';
import type { Clock, MeterRepository, MeterView } from './usage.types.js';

// Admin: the meters with their activity over the last days (#221).
export class ListMeters {
  constructor(
    private readonly meters: MeterRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(): Promise<MeterView[]> {
    const since = new Date(this.clock().getTime() - (METER_ACTIVITY_DAYS - 1) * DAY_IN_MS)
      .toISOString()
      .slice(0, 10);
    const [meters, activity] = await Promise.all([this.meters.list(), this.meters.activity(since)]);
    const byMeter = new Map(activity.map((entry) => [entry.meter, entry]));
    return meters.map((meter) => ({
      meter,
      activity: byMeter.get(meter.key) ?? {
        meter: meter.key,
        lines: 0,
        quantityMicro: 0,
        lastDay: null,
      },
    }));
  }
}
