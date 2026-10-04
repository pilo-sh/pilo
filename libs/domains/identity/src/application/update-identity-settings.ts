import type { IdentitySettings } from '../domain/identity-settings.js';
import type {
  Clock,
  IdentitySettingsRepository,
  UpdateIdentitySettingsInput,
} from './identity.types.js';

export class UpdateIdentitySettings {
  constructor(
    private readonly settings: IdentitySettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateIdentitySettingsInput): Promise<IdentitySettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
