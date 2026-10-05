import {
  DEFAULT_ORGANIZATION_NAME_TEMPLATE,
  FIRST_NAME_PLACEHOLDER,
  ORGANIZATION_NAME_MAX_LENGTH,
} from './organizations.constants.js';
import type { OrganizationSettingsState } from './organizations.types.js';
import { OrganizationsInvalidError } from './errors.js';

// Organization settings of the instance, managed through the admin API.
export class OrganizationSettings {
  private constructor(private state: OrganizationSettingsState) {}

  static initial(): OrganizationSettings {
    return new OrganizationSettings({
      autoCreateOrganization: true,
      defaultOrganizationName: DEFAULT_ORGANIZATION_NAME_TEMPLATE,
      updatedAt: null,
    });
  }

  static restore(state: OrganizationSettingsState): OrganizationSettings {
    return new OrganizationSettings({ ...state });
  }

  change(
    input: { autoCreateOrganization: boolean; defaultOrganizationName: string },
    now: Date,
  ): void {
    const name = input.defaultOrganizationName.trim();
    if (name.length === 0 || name.length > ORGANIZATION_NAME_MAX_LENGTH) {
      throw new OrganizationsInvalidError('defaultOrganizationName is invalid');
    }
    this.state = {
      autoCreateOrganization: input.autoCreateOrganization,
      defaultOrganizationName: name,
      updatedAt: now,
    };
  }

  get autoCreateOrganization(): boolean {
    return this.state.autoCreateOrganization;
  }

  defaultNameFor(firstName: string): string {
    return this.state.defaultOrganizationName
      .replaceAll(FIRST_NAME_PLACEHOLDER, firstName)
      .slice(0, ORGANIZATION_NAME_MAX_LENGTH);
  }

  toState(): OrganizationSettingsState {
    return { ...this.state };
  }
}
