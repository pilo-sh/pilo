import { toMicro } from '../domain/micro.js';
import type { ReservationPolicy } from '../domain/usage.types.js';
import type { UsageSettings } from '../domain/usage-settings.js';
import type { Clock, UsageSettingsRepository } from './usage.types.js';

export class UpdateUsageSettings {
  constructor(
    private readonly settings: UsageSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  // Settings left out keep their value; debtLimit is in credits.
  async execute(input: {
    unitName?: string;
    reservationPolicy?: ReservationPolicy;
    debtLimit?: number;
    reservationDefaultTtlSeconds?: number;
    reservationMaxTtlSeconds?: number;
  }): Promise<UsageSettings> {
    const settings = await this.settings.get();
    const { debtLimit, ...rest } = input;
    settings.change(
      {
        ...rest,
        debtLimitMicro: debtLimit === undefined ? undefined : toMicro(debtLimit, 'debtLimit'),
      },
      this.clock(),
    );
    await this.settings.save(settings);
    return settings;
  }
}
