import type { PROJECT_VISIBILITIES } from './projects.constants.js';

export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];
export type ProjectMetadata = Record<string, unknown>;

export interface ProjectState {
  id: string;
  organizationId: string;
  name: string;
  visibility: ProjectVisibility;
  // Free reference to an object of the customer's product (e.g. an app id). Platform never
  // calls the referenced system.
  externalReference: string | null;
  metadata: ProjectMetadata;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface ProjectChanges {
  name?: string;
  visibility?: ProjectVisibility;
  externalReference?: string | null;
  metadata?: ProjectMetadata;
}

export interface ProjectMemberState {
  id: string;
  projectId: string;
  organizationId: string;
  accountId: string;
  roleId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectSettingsState {
  // Visibility of new projects when the caller does not choose one.
  defaultVisibility: ProjectVisibility;
  updatedAt: Date | null;
}

// A role as the organizations domain describes it (effective permissions).
export interface RoleGrant {
  id: string;
  name: string;
  permissions: string[];
}

export interface Person {
  accountId: string;
  email: string;
  firstName: string;
  hasAccess: boolean;
}
