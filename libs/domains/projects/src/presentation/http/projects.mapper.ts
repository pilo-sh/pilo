import { HttpError } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import type {
  ProjectAccessRequestView,
  ProjectInvitationView,
  ProjectMemberView,
  ProjectPage,
  ProjectView,
} from '../../application/projects.types.js';
import {
  AccessPendingError,
  AccessRequestNotFoundError,
  AccessRequestNotPendingError,
  AccessRequestsNotConfiguredError,
  AlreadyHasAccessError,
  OrganizationConversionRequiredError,
  InvitationEmailMismatchError,
  InvitationNotFoundError,
  InvitationNotPendingError,
  InvitationsNotConfiguredError,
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
import {
  PROJECT_ACCESS_REQUEST_ID_PREFIX,
  PROJECT_ID_PREFIX,
  PROJECT_INVITATION_ID_PREFIX,
  PROJECT_MEMBER_ID_PREFIX,
} from '../../domain/projects.constants.js';
import { ORGANIZATION_ID_PREFIX, PROJECTS_ERROR_CODES } from './projects.constants.js';
import type {
  AdminProjectListResponse,
  ProjectAccessRequestResponse,
  ProjectInvitationResponse,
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
  const { updatedAt, ...state } = settings.toState();
  return { ...state, updatedAt: updatedAt?.toISOString() ?? null };
}

export function toProjectInvitationResponse(
  view: ProjectInvitationView,
): ProjectInvitationResponse {
  const state = view.invitation.toState();
  return {
    id: state.id,
    project: { id: state.projectId, name: view.projectName },
    organization: { id: state.organizationId, name: view.organizationName },
    email: state.email,
    role: { id: view.role.id, name: view.role.name },
    status: view.status,
    invitedBy: { accountId: state.invitedBy, firstName: view.inviterName },
    expiresAt: state.expiresAt.toISOString(),
    respondedAt: state.respondedAt?.toISOString() ?? null,
    createdAt: state.createdAt.toISOString(),
  };
}

export function toProjectAccessRequestResponse(
  view: ProjectAccessRequestView,
): ProjectAccessRequestResponse {
  const state = view.request.toState();
  return {
    id: state.id,
    projectId: state.projectId,
    requester: {
      accountId: state.accountId,
      email: view.profile?.email ?? null,
      firstName: view.profile?.firstName ?? null,
      avatarUrl: view.profile?.avatarUrl ?? null,
    },
    message: state.message,
    status: state.status,
    roleId: state.roleId,
    createdAt: state.createdAt.toISOString(),
    decidedAt: state.decidedAt?.toISOString() ?? null,
  };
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

export function isProjectId(id: string): boolean {
  return hasPrefix(id, PROJECT_ID_PREFIX);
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

export function assertProjectInvitationId(id: string): void {
  if (!hasPrefix(id, PROJECT_INVITATION_ID_PREFIX)) {
    throw new HttpError(404, PROJECTS_ERROR_CODES.invitationNotFound, 'Invitation not found');
  }
}

export function assertProjectAccessRequestId(id: string): void {
  if (!hasPrefix(id, PROJECT_ACCESS_REQUEST_ID_PREFIX)) {
    throw new HttpError(
      404,
      PROJECTS_ERROR_CODES.accessRequestNotFound,
      'Access request not found',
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
  if (error instanceof OrganizationConversionRequiredError) {
    return new HttpError(409, PROJECTS_ERROR_CODES.conversionRequired, error.message);
  }
  if (error instanceof AlreadyHasAccessError) {
    return new HttpError(409, PROJECTS_ERROR_CODES.alreadyHasAccess, error.message);
  }
  if (error instanceof InvitationNotFoundError) {
    return new HttpError(404, PROJECTS_ERROR_CODES.invitationNotFound, error.message);
  }
  if (error instanceof InvitationNotPendingError) {
    return new HttpError(409, PROJECTS_ERROR_CODES.invitationNotPending, error.message, {
      details: { status: error.status },
    });
  }
  if (error instanceof InvitationEmailMismatchError) {
    return new HttpError(403, PROJECTS_ERROR_CODES.invitationEmailMismatch, error.message);
  }
  if (error instanceof InvitationsNotConfiguredError) {
    return new HttpError(422, PROJECTS_ERROR_CODES.invitationsNotConfigured, error.message);
  }
  if (error instanceof AccessRequestNotFoundError) {
    return new HttpError(404, PROJECTS_ERROR_CODES.accessRequestNotFound, error.message);
  }
  if (error instanceof AccessRequestNotPendingError) {
    return new HttpError(409, PROJECTS_ERROR_CODES.accessRequestNotPending, error.message, {
      details: { status: error.status },
    });
  }
  if (error instanceof AccessRequestsNotConfiguredError) {
    return new HttpError(422, PROJECTS_ERROR_CODES.accessRequestsNotConfigured, error.message);
  }
  if (error instanceof ProjectsInvalidError) {
    return new HttpError(400, PROJECTS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

export function toAdminProjectListResponse(page: ProjectPage): AdminProjectListResponse {
  return {
    items: page.items.map((project) => {
      const { id, name, createdAt } = project.toState();
      return { id, name, createdAt: createdAt.toISOString() };
    }),
    pageInfo: { nextCursor: page.nextCursor },
  };
}
