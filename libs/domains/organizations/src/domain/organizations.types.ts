import type {
  BUILT_IN_ROLE_KEYS,
  ORGANIZATION_PERMISSIONS,
  PROJECT_PERMISSIONS,
  ROLE_SCOPES,
} from './organizations.constants.js';

export type RoleScope = (typeof ROLE_SCOPES)[number];
export type OrganizationPermission = (typeof ORGANIZATION_PERMISSIONS)[number];
export type ProjectPermission = (typeof PROJECT_PERMISSIONS)[number];
// A Platform permission or a customer permission (`prefix:name`).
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
  name: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  deletedBy: string | null;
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
  // Create an organization for a person at their first visit with access (default true).
  autoCreateOrganization: boolean;
  // Name of automatically created organizations; `{firstName}` is replaced.
  defaultOrganizationName: string;
  updatedAt: Date | null;
}

// The person a caller acts for, resolved from the session by the identity domain.
export interface Person {
  accountId: string;
  firstName: string;
  hasAccess: boolean;
}
