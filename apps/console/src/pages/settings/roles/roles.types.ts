// The scope of a role: held in an organization, or given on a project.
export type RoleScope = 'organization' | 'project';

// A role members of the customer's organizations hold, as GET /v1/admin/roles answers: built-in
// (with a key) or custom.
export interface PlatformRole {
  id: string;
  key: string | null;
  name: string;
  scope: RoleScope;
  permissions: string[];
  // Members holding it, all organizations (or projects) together.
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

// The permissions Platform enforces, by role scope (GET /v1/admin/permissions).
export type PermissionCatalog = Readonly<Record<RoleScope, readonly string[]>>;

// The body of POST /v1/admin/roles; PATCH takes its name and permissions.
export interface RoleInput {
  name: string;
  scope: RoleScope;
  permissions: string[];
}

// A role's sheet: its name, the Platform permissions checked and the custom ones.
export interface RoleForm {
  name: string;
  checked: string[];
  custom: string[];
}

// A group of checkboxes in the role's sheet.
export interface PermissionGroup {
  id: string;
  permissions: readonly string[];
}
