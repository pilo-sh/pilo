import {
  PROJECT_ID_PLACEHOLDER,
  REQUEST_ID_PLACEHOLDER,
  TOKEN_PLACEHOLDER,
} from './projects.constants.js';
import type {
  ProjectSettingsChanges,
  ProjectSettingsState,
  ProjectVisibility,
} from './projects.types.js';
import { AccessRequestsNotConfiguredError, InvitationsNotConfiguredError } from './errors.js';
import { assertUrlTemplate, fillUrlTemplate } from './url-template.js';

// Project settings of the instance, managed through the admin API.
export class ProjectSettings {
  private constructor(private state: ProjectSettingsState) {}

  static initial(): ProjectSettings {
    return new ProjectSettings({
      defaultVisibility: 'organization',
      invitationUrlTemplate: null,
      accessRequestUrlTemplate: null,
      invitationsGrantAccess: true,
      updatedAt: null,
    });
  }

  static restore(state: ProjectSettingsState): ProjectSettings {
    return new ProjectSettings({ ...state });
  }

  // Fields left out keep their value.
  change(changes: ProjectSettingsChanges, now: Date): void {
    const next = { ...this.state, ...changes, updatedAt: now };
    if (next.invitationUrlTemplate !== null) {
      assertUrlTemplate('invitationUrlTemplate', next.invitationUrlTemplate, {
        required: [TOKEN_PLACEHOLDER],
        allowed: [TOKEN_PLACEHOLDER],
      });
    }
    if (next.accessRequestUrlTemplate !== null) {
      assertUrlTemplate('accessRequestUrlTemplate', next.accessRequestUrlTemplate, {
        required: [],
        allowed: [PROJECT_ID_PLACEHOLDER, REQUEST_ID_PLACEHOLDER],
      });
    }
    this.state = next;
  }

  get defaultVisibility(): ProjectVisibility {
    return this.state.defaultVisibility;
  }

  get invitationsGrantAccess(): boolean {
    return this.state.invitationsGrantAccess;
  }

  invitationUrl(token: string): string {
    if (this.state.invitationUrlTemplate === null) {
      throw new InvitationsNotConfiguredError();
    }
    return fillUrlTemplate(this.state.invitationUrlTemplate, { [TOKEN_PLACEHOLDER]: token });
  }

  assertInvitationsConfigured(): void {
    this.invitationUrl('');
  }

  accessRequestUrl(projectId: string, requestId: string): string {
    if (this.state.accessRequestUrlTemplate === null) {
      throw new AccessRequestsNotConfiguredError();
    }
    return fillUrlTemplate(this.state.accessRequestUrlTemplate, {
      [PROJECT_ID_PLACEHOLDER]: projectId,
      [REQUEST_ID_PLACEHOLDER]: requestId,
    });
  }

  assertAccessRequestsConfigured(): void {
    this.accessRequestUrl('', '');
  }

  toState(): ProjectSettingsState {
    return { ...this.state };
  }
}
