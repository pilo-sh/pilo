import {
  DEFAULT_ORGANIZATION_NAME_TEMPLATE,
  FIRST_NAME_PLACEHOLDER,
  ORGANIZATION_ID_PLACEHOLDER,
  ORGANIZATION_NAME_MAX_LENGTH,
  REQUEST_ID_PLACEHOLDER,
  TOKEN_PLACEHOLDER,
} from './organizations.constants.js';
import type {
  OrganizationKind,
  OrganizationSettingsChanges,
  OrganizationSettingsState,
} from './organizations.types.js';
import {
  AccessRequestsNotConfiguredError,
  InvitationsNotConfiguredError,
  OrganizationKindDisabledError,
  OrganizationsInvalidError,
} from './errors.js';
import { assertUrlTemplate, fillUrlTemplate } from './url-template.js';

// Organization settings of the instance, managed through the admin API.
export class OrganizationSettings {
  private constructor(private state: OrganizationSettingsState) {}

  static initial(): OrganizationSettings {
    return new OrganizationSettings({
      autoCreateOrganization: true,
      personalOrganizationEnabled: false,
      autoCreatePersonalOrganization: false,
      teamOrganizationsEnabled: true,
      defaultOrganizationName: DEFAULT_ORGANIZATION_NAME_TEMPLATE,
      invitationUrlTemplate: null,
      accessRequestUrlTemplate: null,
      invitationsGrantAccess: true,
      updatedAt: null,
    });
  }

  static restore(state: OrganizationSettingsState): OrganizationSettings {
    return new OrganizationSettings({ ...state });
  }

  // Fields left out keep their value.
  change(changes: OrganizationSettingsChanges, now: Date): void {
    const next = { ...this.state, ...changes, updatedAt: now };
    next.defaultOrganizationName = next.defaultOrganizationName.trim();
    if (
      next.defaultOrganizationName.length === 0 ||
      next.defaultOrganizationName.length > ORGANIZATION_NAME_MAX_LENGTH
    ) {
      throw new OrganizationsInvalidError('defaultOrganizationName is invalid');
    }
    if (!next.personalOrganizationEnabled && !next.teamOrganizationsEnabled) {
      throw new OrganizationsInvalidError(
        'personalOrganizationEnabled or teamOrganizationsEnabled must be true',
      );
    }
    if (next.autoCreatePersonalOrganization && !next.personalOrganizationEnabled) {
      throw new OrganizationsInvalidError(
        'autoCreatePersonalOrganization requires personalOrganizationEnabled',
      );
    }
    if (next.autoCreateOrganization && !next.teamOrganizationsEnabled) {
      throw new OrganizationsInvalidError(
        'autoCreateOrganization requires teamOrganizationsEnabled',
      );
    }
    if (next.autoCreateOrganization && next.autoCreatePersonalOrganization) {
      throw new OrganizationsInvalidError(
        'autoCreateOrganization and autoCreatePersonalOrganization cannot both be true',
      );
    }
    if (next.invitationUrlTemplate !== null) {
      assertUrlTemplate('invitationUrlTemplate', next.invitationUrlTemplate, {
        required: [TOKEN_PLACEHOLDER],
        allowed: [TOKEN_PLACEHOLDER],
      });
    }
    if (next.accessRequestUrlTemplate !== null) {
      assertUrlTemplate('accessRequestUrlTemplate', next.accessRequestUrlTemplate, {
        required: [],
        allowed: [ORGANIZATION_ID_PLACEHOLDER, REQUEST_ID_PLACEHOLDER],
      });
    }
    this.state = next;
  }

  get autoCreateOrganization(): boolean {
    return this.state.autoCreateOrganization;
  }

  get personalOrganizationEnabled(): boolean {
    return this.state.personalOrganizationEnabled;
  }

  get autoCreatePersonalOrganization(): boolean {
    return this.state.autoCreatePersonalOrganization;
  }

  get teamOrganizationsEnabled(): boolean {
    return this.state.teamOrganizationsEnabled;
  }

  assertKindEnabled(kind: OrganizationKind): void {
    const enabled =
      kind === 'PERSONAL'
        ? this.state.personalOrganizationEnabled
        : this.state.teamOrganizationsEnabled;
    if (!enabled) {
      throw new OrganizationKindDisabledError(kind);
    }
  }

  get invitationsGrantAccess(): boolean {
    return this.state.invitationsGrantAccess;
  }

  defaultNameFor(firstName: string): string {
    return this.state.defaultOrganizationName
      .replaceAll(FIRST_NAME_PLACEHOLDER, firstName)
      .slice(0, ORGANIZATION_NAME_MAX_LENGTH);
  }

  assertInvitationsConfigured(): void {
    if (this.state.invitationUrlTemplate === null) {
      throw new InvitationsNotConfiguredError();
    }
  }

  invitationUrl(token: string): string {
    if (this.state.invitationUrlTemplate === null) {
      throw new InvitationsNotConfiguredError();
    }
    return fillUrlTemplate(this.state.invitationUrlTemplate, { [TOKEN_PLACEHOLDER]: token });
  }

  assertAccessRequestsConfigured(): void {
    if (this.state.accessRequestUrlTemplate === null) {
      throw new AccessRequestsNotConfiguredError();
    }
  }

  accessRequestUrl(organizationId: string, requestId: string): string {
    if (this.state.accessRequestUrlTemplate === null) {
      throw new AccessRequestsNotConfiguredError();
    }
    return fillUrlTemplate(this.state.accessRequestUrlTemplate, {
      [ORGANIZATION_ID_PLACEHOLDER]: organizationId,
      [REQUEST_ID_PLACEHOLDER]: requestId,
    });
  }

  toState(): OrganizationSettingsState {
    return { ...this.state };
  }
}
