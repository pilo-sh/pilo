import type {
  ACTIVITY_CATEGORIES,
  ACTIVITY_TYPES_BY_CATEGORY,
  MEMBER_JOIN_ROUTES,
  ACCESS_REQUEST_STATUSES,
  BUILT_IN_ROLE_KEYS,
  INVITATION_STATUSES,
  LOGO_CONTENT_TYPES,
  ORGANIZATION_KINDS,
  ORGANIZATION_PERMISSIONS,
  PROJECT_PERMISSIONS,
  ROLE_SCOPES,
} from './organizations.constants.js';

export type RoleScope = (typeof ROLE_SCOPES)[number];
export type OrganizationKind = (typeof ORGANIZATION_KINDS)[number];
export type OrganizationPermission = (typeof ORGANIZATION_PERMISSIONS)[number];
export type ProjectPermission = (typeof PROJECT_PERMISSIONS)[number];
// A Pilo permission or a customer permission (`prefix:name`).
export type Permission = string;
export type BuiltInRoleKey = (typeof BUILT_IN_ROLE_KEYS)[number];

export interface RoleState {
  id: string;
  // Set for built-in roles only.
  key: BuiltInRoleKey | null;
  name: string;
  scope: RoleScope;
  permissions: Permission[];
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationState {
  id: string;
  kind: OrganizationKind;
  // null for a PERSONAL organization: never exposed, never invented.
  name: string | null;
  // An image Pilo serves (a path of the API) or the application's own https address (ADR-026).
  logoUrl: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export type LogoContentType = (typeof LOGO_CONTENT_TYPES)[number];

// An image read from an upload: its detected type and its bytes, metadata removed (ADR-026 § 2).
export interface LogoImage {
  contentType: LogoContentType;
  bytes: Buffer;
}

export interface MembershipState {
  id: string;
  organizationId: string;
  accountId: string;
  roleId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationSettingsState {
  // Create a TEAM organization for a person at their first visit with access, when they belong
  // to none (default true).
  autoCreateOrganization: boolean;
  // A person may have a PERSONAL organization (default false).
  personalOrganizationEnabled: boolean;
  // Guarantee it: a person with access always has one available, created when missing, also
  // after converting or deleting it (default false).
  ensurePersonalOrganization: boolean;
  // People may create TEAM organizations and convert their PERSONAL one (default true).
  teamOrganizationsEnabled: boolean;
  // Name of automatically created organizations; `{firstName}` is replaced.
  defaultOrganizationName: string;
  // Invitation link of the front, with `{token}`; invitations are refused until it is set.
  invitationUrlTemplate: string | null;
  // Page of the front where access requests are reviewed, with `{organizationId}` and/or
  // `{requestId}`; access requests are refused until it is set.
  accessRequestUrlTemplate: string | null;
  // Accepting an invitation gives access to a person still on the waitlist (default true).
  invitationsGrantAccess: boolean;
  updatedAt: Date | null;
}

export type OrganizationSettingsChanges = Partial<Omit<OrganizationSettingsState, 'updatedAt'>>;

// The person a caller acts for, resolved from the session by the identity domain.
export interface Person {
  accountId: string;
  email: string;
  firstName: string;
  hasAccess: boolean;
  // Whether the person proved they read this email address (identity).
  emailVerified: boolean;
}

export type StoredInvitationStatus = (typeof INVITATION_STATUSES)[number];
export type InvitationStatus = StoredInvitationStatus | 'expired';

export interface InvitationState {
  id: string;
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

export interface AccessRequestState {
  id: string;
  organizationId: string;
  accountId: string;
  message: string | null;
  status: AccessRequestStatus;
  // Role given when accepted.
  roleId: string | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];
export type ActivityType = (typeof ACTIVITY_TYPES_BY_CATEGORY)[ActivityCategory][number];

// One thing that happened to an organization (ADR-021): ids and the few fields describing the
// change, never personal data beyond ids.
export interface ActivityEntry {
  id: string;
  organizationId: string;
  category: ActivityCategory;
  type: ActivityType;
  data: Record<string, unknown>;
  occurredAt: Date;
}

// An event another domain reports, as it gives it.
export interface ReportedEvent {
  type: string;
  data: Record<string, unknown>;
  occurredAt: Date;
}
export type MemberJoinRoute = (typeof MEMBER_JOIN_ROUTES)[number];
