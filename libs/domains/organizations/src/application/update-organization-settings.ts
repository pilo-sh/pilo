import type { OrganizationSettings } from '../domain/organization-settings.js';
import type {
  Clock,
  OrganizationSettingsRepository,
  UpdateOrganizationSettingsInput,
} from './organizations.types.js';

// Fields left out keep their value.
export class UpdateOrganizationSettings {
  constructor(
    private readonly settings: OrganizationSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateOrganizationSettingsInput): Promise<OrganizationSettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
