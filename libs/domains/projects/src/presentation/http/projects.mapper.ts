import { HttpError } from '@pilo-platform/http';
import { ID_PATTERN } from '@pilo-platform/ids';
import type { ProjectMemberView, ProjectView } from '../../application/projects.types.js';
import {
  AccessPendingError,
  AlreadyProjectMemberError,
  NotOrganizationMemberError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  ProjectMemberNotFoundError,
  ProjectNotFoundError,
  ProjectsInvalidError,
  RoleNotFoundError,
} from '../../domain/errors.js';
import type { ProjectSettings } from '../../domain/project-settings.js';
import { PROJECT_ID_PREFIX, PROJECT_MEMBER_ID_PREFIX } from '../../domain/projects.constants.js';
import { ORGANIZATION_ID_PREFIX, PROJECTS_ERROR_CODES } from './projects.constants.js';
import type {
  ProjectMemberResponse,
  ProjectResponse,
  ProjectSettingsResponse,
} from './projects.types.js';

export function toProjectResponse(view: ProjectView): ProjectResponse {
  const state = view.project.toState();
  return {
    id: state.id,
    organization: { id: state.organizationId, name: view.organizationName },
    name: state.name,
    visibility: state.visibility,
    externalReference: state.externalReference,
    metadata: state.metadata,
    createdBy: state.createdBy,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
    pinned: view.pinned,
    role: view.role ? { id: view.role.id, name: view.role.name } : null,
    permissions: view.permissions,
  };
}

export function toProjectMemberResponse(view: ProjectMemberView): ProjectMemberResponse {
  const state = view.member.toState();
  return {
    id: state.id,
    accountId: state.accountId,
    email: view.profile?.email ?? null,
    firstName: view.profile?.firstName ?? null,
    avatarUrl: view.profile?.avatarUrl ?? null,
    role: { id: view.role.id, name: view.role.name },
    organizationMember: view.organizationMember,
    addedAt: state.createdAt.toISOString(),
  };
}

export function toProjectSettingsResponse(settings: ProjectSettings): ProjectSettingsResponse {
  const { defaultVisibility, updatedAt } = settings.toState();
  return { defaultVisibility, updatedAt: updatedAt?.toISOString() ?? null };
}

function hasPrefix(id: string, prefix: string): boolean {
  return id.startsWith(`${prefix}_`) && ID_PATTERN.test(id);
}

// Malformed ids are not found, like unknown ones.
export function assertOrganizationId(id: string): void {
  if (!hasPrefix(id, ORGANIZATION_ID_PREFIX)) {
    throw new HttpError(404, PROJECTS_ERROR_CODES.organizationNotFound, 'Organization not found');
  }
}

export function assertProjectId(id: string): void {
  if (!hasPrefix(id, PROJECT_ID_PREFIX)) {
    throw new HttpError(404, PROJECTS_ERROR_CODES.projectNotFound, 'Project not found');
  }
}

export function assertProjectMemberId(id: string): void {
  if (!hasPrefix(id, PROJECT_MEMBER_ID_PREFIX)) {
    throw new HttpError(
      404,
      PROJECTS_ERROR_CODES.projectMemberNotFound,
      'Project member not found',
    );
  }
}

export function toProjectsHttpError(error: unknown): unknown {
  if (error instanceof PersonNotAuthenticatedError) {
    return new HttpError(401, PROJECTS_ERROR_CODES.sessionInvalid, error.message);
  }
  if (error instanceof AccessPendingError) {
    return new HttpError(403, PROJECTS_ERROR_CODES.accessPending, error.message);
  }
  if (error instanceof OrganizationNotFoundError) {
    return new HttpError(404, PROJECTS_ERROR_CODES.organizationNotFound, error.message);
  }
  if (error instanceof ProjectNotFoundError) {
    return new HttpError(404, PROJECTS_ERROR_CODES.projectNotFound, error.message);
  }
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, PROJECTS_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  if (error instanceof ProjectMemberNotFoundError) {
    return new HttpError(404, PROJECTS_ERROR_CODES.projectMemberNotFound, error.message);
  }
  if (error instanceof AlreadyProjectMemberError) {
    return new HttpError(409, PROJECTS_ERROR_CODES.alreadyProjectMember, error.message);
  }
  if (error instanceof NotOrganizationMemberError) {
    return new HttpError(422, PROJECTS_ERROR_CODES.notOrganizationMember, error.message);
  }
  if (error instanceof RoleNotFoundError) {
    return new HttpError(404, PROJECTS_ERROR_CODES.roleNotFound, error.message);
  }
  if (error instanceof ProjectsInvalidError) {
    return new HttpError(400, PROJECTS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}
