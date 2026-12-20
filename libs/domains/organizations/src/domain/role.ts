import {
  CUSTOM_PERMISSION_PATTERN,
  MAX_ROLE_PERMISSIONS,
  ORGANIZATION_PERMISSIONS,
  OWNER_ROLE_KEY,
  PROJECT_PERMISSIONS,
  ROLE_NAME_MAX_LENGTH,
} from './organizations.constants.js';
import type { Permission, RoleScope, RoleState } from './organizations.types.js';
import { OrganizationsInvalidError, RoleProtectedError } from './errors.js';

export function isCustomPermission(permission: string): boolean {
  return CUSTOM_PERMISSION_PATTERN.test(permission);
}

// Organization roles may hold organization, project and custom permissions; project roles
// project and custom ones.
export function allowedPermissions(scope: RoleScope): readonly string[] {
  return scope === 'organization'
    ? [...ORGANIZATION_PERMISSIONS, ...PROJECT_PERMISSIONS]
    : PROJECT_PERMISSIONS;
}

function normalizePermissions(scope: RoleScope, permissions: Permission[]): Permission[] {
  const unique = [...new Set(permissions)];
  if (unique.length > MAX_ROLE_PERMISSIONS) {
    throw new OrganizationsInvalidError(`A role holds at most ${MAX_ROLE_PERMISSIONS} permissions`);
  }
  const allowed = allowedPermissions(scope);
  const invalid = unique.filter(
    (permission) => !allowed.includes(permission) && !isCustomPermission(permission),
  );
  if (invalid.length > 0) {
    throw new OrganizationsInvalidError(
      `Permissions not allowed for a ${scope} role: ${invalid.join(', ')}`,
    );
  }
  return unique.toSorted();
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > ROLE_NAME_MAX_LENGTH) {
    throw new OrganizationsInvalidError(
      `name must contain between 1 and ${ROLE_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// A named set of permissions for a scope, managed through the admin API.
export class Role {
  // The custom permissions the application's roles hold: the owner holds them too (#473).
  private constructor(
    private state: RoleState,
    private readonly customOfApplication: readonly Permission[] = [],
  ) {}

  static define(input: {
    id: string;
    name: string;
    scope: RoleScope;
    permissions: Permission[];
    now: Date;
  }): Role {
    return new Role({
      id: input.id,
      key: null,
      name: normalizeName(input.name),
      scope: input.scope,
      permissions: normalizePermissions(input.scope, input.permissions),
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  // `customOfApplication`: the custom permissions held by the application's roles, which the
  // owner's effective permissions list (#473). Ignored for any other role.
  static restore(state: RoleState, customOfApplication: readonly Permission[] = []): Role {
    return new Role({ ...state, permissions: [...state.permissions] }, customOfApplication);
  }

  change(input: { name?: string; permissions?: Permission[]; now: Date }): void {
    if (this.isOwner) {
      throw new RoleProtectedError('The owner role cannot be changed');
    }
    this.state = {
      ...this.state,
      name: input.name === undefined ? this.state.name : normalizeName(input.name),
      permissions:
        input.permissions === undefined
          ? this.state.permissions
          : normalizePermissions(this.state.scope, input.permissions),
      updatedAt: input.now,
    };
  }

  assertDeletable(): void {
    if (this.state.key !== null) {
      throw new RoleProtectedError('Built-in roles can be adjusted but not deleted');
    }
  }

  // The owner role holds every permission, including future and custom ones.
  grants(permission: Permission): boolean {
    return this.isOwner || this.state.permissions.includes(permission);
  }

  get id(): string {
    return this.state.id;
  }

  get scope(): RoleScope {
    return this.state.scope;
  }

  get isOwner(): boolean {
    return this.state.key === OWNER_ROLE_KEY;
  }

  // Effective permissions: for the owner, every permission Pilo knows and every custom one the
  // application's roles hold, since it holds them all (#473).
  get permissions(): Permission[] {
    return this.isOwner
      ? [
          ...allowedPermissions(this.state.scope),
          ...new Set(
            [...this.state.permissions, ...this.customOfApplication]
              .filter(isCustomPermission)
              .toSorted(),
          ),
        ]
      : [...this.state.permissions];
  }

  toState(): RoleState {
    return { ...this.state, permissions: [...this.state.permissions] };
  }
}
