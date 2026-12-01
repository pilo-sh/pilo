import {
  BUILT_IN_ROLE_ORDER,
  CUSTOM_PERMISSION_PATTERN,
  MAX_ROLE_PERMISSIONS,
  OWNER_ROLE_KEY,
  ROLE_NAME_MAX_LENGTH,
} from './roles.constants';
import type {
  PermissionCatalog,
  PermissionGroup,
  PlatformRole,
  RoleForm,
  RoleInput,
  RoleScope,
} from './roles.types';

// The Platform permissions a role of this scope may hold: an organization role may also hold
// project permissions (they apply to every project of the organization).
export function scopePermissions(scope: RoleScope, catalog: PermissionCatalog): string[] {
  return scope === 'organization'
    ? [...catalog.organization, ...catalog.project]
    : [...catalog.project];
}

export function permissionGroups(scope: RoleScope, catalog: PermissionCatalog): PermissionGroup[] {
  return scope === 'organization'
    ? [
        { id: 'organization', permissions: catalog.organization },
        { id: 'everyProject', permissions: catalog.project },
      ]
    : [{ id: 'project', permissions: catalog.project }];
}

// The owner always holds every permission and is never changed.
export function isOwnerRole(role: PlatformRole): boolean {
  return role.key === OWNER_ROLE_KEY;
}

// A permission's message key: its dots would be read as a path.
export function permissionLabelKey(permission: string): string {
  return `memberRoles.permissionNames.${permission.replaceAll('.', '_')}`;
}

export function isCustomPermission(value: string): boolean {
  return CUSTOM_PERMISSION_PATTERN.test(value);
}

function rank(role: PlatformRole): number {
  return role.key === null ? BUILT_IN_ROLE_ORDER.length : BUILT_IN_ROLE_ORDER.indexOf(role.key);
}

// Built-in roles first, in their own order; custom ones by creation.
export function sortRoles(roles: readonly PlatformRole[], scope: RoleScope): PlatformRole[] {
  return roles
    .filter((role) => role.scope === scope)
    .toSorted((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt));
}

// A role's sheet: the Platform permissions of its scope checked, the others its own.
export function roleForm(
  scope: RoleScope,
  catalog: PermissionCatalog,
  role?: PlatformRole,
): RoleForm {
  const platform = scopePermissions(scope, catalog);
  const held = role?.permissions ?? [];
  return {
    name: role?.name ?? '',
    checked: held.filter((permission) => platform.includes(permission)),
    custom: held.filter((permission) => !platform.includes(permission)),
  };
}

// What the API would refuse: a name of 1 to 50 characters, custom permissions written
// `prefix:name`, at most 100 permissions.
export function roleProblems(form: RoleForm): string[] {
  const name = form.name.trim();
  return [
    ...(name && name.length <= ROLE_NAME_MAX_LENGTH ? [] : ['name']),
    ...(form.custom.every(isCustomPermission) &&
    form.checked.length + form.custom.length <= MAX_ROLE_PERMISSIONS
      ? []
      : ['permissions']),
  ];
}

export function roleInput(scope: RoleScope, form: RoleForm): RoleInput {
  return { name: form.name.trim(), scope, permissions: [...form.checked, ...form.custom] };
}

// Adds what is typed when it is a permission; false when it is not. The sheet calls it before
// saving too, so a permission still being typed is kept.
export function commitPermission(
  draft: string,
  permissions: readonly string[],
): { ok: boolean; permissions: string[] } {
  const value = draft.trim().toLowerCase();
  if (!value) return { ok: true, permissions: [...permissions] };
  if (!isCustomPermission(value)) return { ok: false, permissions: [...permissions] };
  return {
    ok: true,
    permissions: permissions.includes(value) ? [...permissions] : [...permissions, value],
  };
}
