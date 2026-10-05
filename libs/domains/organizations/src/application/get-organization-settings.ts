import type { OrganizationSettings } from '../domain/organization-settings.js';
import type { OrganizationSettingsRepository } from './organizations.types.js';

export class GetOrganizationSettings {
  constructor(private readonly settings: OrganizationSettingsRepository) {}

  execute(): Promise<OrganizationSettings> {
    return this.settings.get();
  }
}
