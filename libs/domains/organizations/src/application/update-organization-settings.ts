import type { OrganizationSettings } from '../domain/organization-settings.js';
import type { Clock, OrganizationSettingsRepository } from './organizations.types.js';

export class UpdateOrganizationSettings {
  constructor(
    private readonly settings: OrganizationSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    autoCreateOrganization: boolean;
    defaultOrganizationName: string;
  }): Promise<OrganizationSettings> {
    const settings = await this.settings.get();
    settings.change(input, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
