import type { RoleScope } from './roles.types';

// libs/domains/organizations, organizations-admin.controller.ts.
export const ROLES_API = {
  roles: '/v1/admin/roles',
  permissions: '/v1/admin/permissions',
} as const;

export const ROLES_QUERY_KEYS = {
  roles: ['roles'],
  permissions: ['permissions'],
} as const;

export const ROLE_SCOPES: readonly RoleScope[] = ['organization', 'project'];
// The role every organization has an owner of: it always holds every permission and is never
// changed (OWNER_ROLE_KEY).
export const OWNER_ROLE_KEY = 'owner';
// The role rules (organizations.constants.ts).
export const ROLE_NAME_MAX_LENGTH = 50;
export const MAX_ROLE_PERMISSIONS = 100;
export const CUSTOM_PERMISSION_PATTERN = /^[a-z][a-z0-9-]{0,30}:[a-z][a-z0-9._-]{0,63}$/;
// A row shows this many permissions, then how many more.
export const ROLE_PERMISSIONS_SHOWN = 3;
// The built-in roles' order (BUILT_IN_ROLE_KEYS).
export const BUILT_IN_ROLE_ORDER: readonly string[] = [
  'owner',
  'admin',
  'member',
  'editor',
  'viewer',
];
// Keys that add a typed permission beside Enter.
export const PERMISSION_SEPARATOR_KEYS: readonly string[] = [' ', ','];
