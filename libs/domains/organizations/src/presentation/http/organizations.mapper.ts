import { HttpError } from '@pilo-platform/http';
import type {
  MemberAccess,
  MemberView,
  PermissionCatalog,
} from '../../application/organizations.types.js';
import {
  AccessPendingError,
  LastOwnerError,
  MembershipNotFoundError,
  OrganizationNotFoundError,
  OrganizationsInvalidError,
  OwnerRequiredError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  RoleInUseError,
  RoleNameTakenError,
  RoleNotFoundError,
  RoleProtectedError,
} from '../../domain/errors.js';
import type { OrganizationSettings } from '../../domain/organization-settings.js';
import type { Role } from '../../domain/role.js';
import { ORGANIZATIONS_ERROR_CODES } from './organizations.constants.js';
import type {
  MemberResponse,
  OrganizationResponse,
  OrganizationSettingsResponse,
  PermissionCatalogResponse,
  RoleResponse,
} from './organizations.types.js';

export function toOrganizationResponse(access: MemberAccess): OrganizationResponse {
  const { id, name, createdBy, createdAt, updatedAt } = access.organization.toState();
  const { name: roleName } = access.role.toState();
  return {
    id,
    name,
    createdBy,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    membershipId: access.membership.id,
    role: { id: access.role.id, name: roleName },
    permissions: access.role.permissions,
  };
}

export function toMemberResponse(view: MemberView): MemberResponse {
  const { id, accountId, createdAt } = view.membership.toState();
  return {
    id,
    accountId,
    email: view.profile?.email ?? null,
    firstName: view.profile?.firstName ?? null,
    avatarUrl: view.profile?.avatarUrl ?? null,
    role: { id: view.role.id, name: view.role.toState().name },
    joinedAt: createdAt.toISOString(),
  };
}

export function toRoleResponse(role: Role): RoleResponse {
  const { id, key, name, scope, createdAt, updatedAt } = role.toState();
  return {
    id,
    key,
    name,
    scope,
    permissions: role.permissions,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toPermissionCatalogResponse(catalog: PermissionCatalog): PermissionCatalogResponse {
  return { organization: [...catalog.organization], project: [...catalog.project] };
}

export function toOrganizationSettingsResponse(
  settings: OrganizationSettings,
): OrganizationSettingsResponse {
  const { autoCreateOrganization, defaultOrganizationName, updatedAt } = settings.toState();
  return {
    autoCreateOrganization,
    defaultOrganizationName,
    updatedAt: updatedAt?.toISOString() ?? null,
  };
}

export function organizationNotFound(): HttpError {
  return new HttpError(
    404,
    ORGANIZATIONS_ERROR_CODES.organizationNotFound,
    'Organization not found',
  );
}

export function membershipNotFound(): HttpError {
  return new HttpError(404, ORGANIZATIONS_ERROR_CODES.membershipNotFound, 'Member not found');
}

export function roleNotFound(): HttpError {
  return new HttpError(404, ORGANIZATIONS_ERROR_CODES.roleNotFound, 'Role not found');
}

export function toOrganizationsHttpError(error: unknown): unknown {
  if (error instanceof PersonNotAuthenticatedError) {
    return new HttpError(401, ORGANIZATIONS_ERROR_CODES.sessionInvalid, error.message);
  }
  if (error instanceof AccessPendingError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.accessPending, error.message);
  }
  if (error instanceof OrganizationNotFoundError) {
    return organizationNotFound();
  }
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  if (error instanceof OwnerRequiredError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.ownerRequired, error.message);
  }
  if (error instanceof LastOwnerError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.lastOwner, error.message);
  }
  if (error instanceof MembershipNotFoundError) {
    return membershipNotFound();
  }
  if (error instanceof RoleNotFoundError) {
    return roleNotFound();
  }
  if (error instanceof RoleProtectedError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.roleProtected, error.message);
  }
  if (error instanceof RoleInUseError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.roleInUse, error.message);
  }
  if (error instanceof RoleNameTakenError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.roleNameTaken, error.message);
  }
  if (error instanceof OrganizationsInvalidError) {
    return new HttpError(400, ORGANIZATIONS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}
