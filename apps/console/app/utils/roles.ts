import {
  CUSTOM_PERMISSION_PATTERN,
  MAX_ROLE_PERMISSIONS,
  OWNER_ROLE_KEY,
  ROLE_NAME_MAX_LENGTH,
} from '~/console.constants';
import type {
  PermissionCatalog,
  PlatformRole,
  RoleForm,
  RoleInput,
  RoleScope,
} from '~/console.types';

// The Platform permissions a role of this scope may hold: an organization role may also hold
// project permissions (they apply to every project of the organization).
export function scopePermissions(scope: RoleScope, catalog: PermissionCatalog): string[] {
  return scope === 'organization'
    ? [...catalog.organization, ...catalog.project]
    : [...catalog.project];
}

// The owner always holds every permission and is never changed.
export const isOwnerRole = (role: PlatformRole) => role.key === OWNER_ROLE_KEY;

// A permission's translation key: its dots would be read as a path.
export const permissionLabelKey = (permission: string) =>
  `memberRoles.permissionNames.${permission.replaceAll('.', '_')}`;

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

// What the API would refuse (libs/domains/organizations): a name of 1 to 50 characters, custom
// permissions written `prefix:name`, at most 100 permissions.
export function roleProblems(form: RoleForm): string[] {
  const name = form.name.trim();
  return [
    ...(name && name.length <= ROLE_NAME_MAX_LENGTH ? [] : ['name']),
    ...(form.custom.every((permission) => CUSTOM_PERMISSION_PATTERN.test(permission)) &&
    form.checked.length + form.custom.length <= MAX_ROLE_PERMISSIONS
      ? []
      : ['permissions']),
  ];
}

export function roleInput(scope: RoleScope, form: RoleForm): RoleInput {
  return { name: form.name.trim(), scope, permissions: [...form.checked, ...form.custom] };
}
