import type {
  ACCESS_REQUEST_STATUSES,
  INVITATION_STATUSES,
  PROJECT_VISIBILITIES,
} from './projects.constants.js';

export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];
export type ProjectMetadata = Record<string, unknown>;

export interface ProjectState {
  id: string;
  organizationId: string;
  name: string;
  visibility: ProjectVisibility;
  // Free reference to an object of the customer's product (e.g. an app id). Pilo never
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
  // Project invitation page of the front, with `{token}`; invitations are refused until set.
  invitationUrlTemplate: string | null;
  // Page of the front where a project access request is reviewed, with `{projectId}` and/or
  // `{requestId}`; access requests are refused until set.
  accessRequestUrlTemplate: string | null;
  // Accepting a project invitation gives access to a person still on the waitlist.
  invitationsGrantAccess: boolean;
  updatedAt: Date | null;
}

export type ProjectSettingsChanges = Partial<Omit<ProjectSettingsState, 'updatedAt'>>;

export type StoredInvitationStatus = (typeof INVITATION_STATUSES)[number];
export type InvitationStatus = StoredInvitationStatus | 'expired';

export interface ProjectInvitationState {
  id: string;
  projectId: string;
  organizationId: string;
  email: string;
  roleId: string;
  // SHA-256 of the link token; the token itself is only emailed.
  tokenHash: string;
  invitedBy: string;
  status: StoredInvitationStatus;
  expiresAt: Date;
  respondedBy: string | null;
  respondedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AccessRequestStatus = (typeof ACCESS_REQUEST_STATUSES)[number];

export interface ProjectAccessRequestState {
  id: string;
  projectId: string;
  organizationId: string;
  accountId: string;
  message: string | null;
  status: AccessRequestStatus;
  // Project role given when accepted.
  roleId: string | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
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
  // Whether the person proved the address is theirs: invitations are found by it (#497).
  emailVerified: boolean;
}
