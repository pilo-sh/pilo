import { HttpError, toCsv } from '@pilo/http';
import { ImageFormatUnsupportedError, ImageTooLargeError } from '@pilo/images';
import type {
  ActivityPage,
  AdminMemberPage,
  AccessRequestView,
  InvitationView,
  MemberView,
  AdminOrganizationDetail,
  AdminOrganizationItem,
  MemberAccess,
  OrganizationPage,
  PermissionCatalog,
  RoleView,
} from '../../application/organizations.types.js';
import {
  AccessPendingError,
  AccessRequestNotFoundError,
  AccessRequestNotPendingError,
  AccessRequestsNotConfiguredError,
  AlreadyMemberError,
  EmailNotVerifiedError,
  OrganizationAlreadyTeamError,
  OrganizationConversionRequiredError,
  OrganizationKindDisabledError,
  PersonalOrganizationExistsError,
  InvitationEmailMismatchError,
  InvitationNotFoundError,
  InvitationNotPendingError,
  InvitationsNotConfiguredError,
  LastOwnerError,
  OrganizationExportTooLargeError,
  OrganizationHasActiveSubscriptionsError,
  MembershipNotFoundError,
  OrganizationNotFoundError,
  AccountNotFoundError,
  OrganizationLogoNotFoundError,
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
import type { Organization } from '../../domain/organization.js';
import type { Role } from '../../domain/role.js';
import { ORGANIZATION_CSV_COLUMNS, ORGANIZATIONS_ERROR_CODES } from './organizations.constants.js';
import type {
  AccessRequestResponse,
  ActivityListResponse,
  AdminMemberListResponse,
  DirectoryMemberListResponse,
  AccountOrganizationsResponse,
  AdminOrganizationDetailResponse,
  AdminOrganizationListResponse,
  DirectoryAccountOrganizationsResponse,
  DirectoryOrganizationResponse,
  InvitationResponse,
  MemberResponse,
  OrganizationResponse,
  OrganizationSettingsResponse,
  PermissionCatalogResponse,
  RoleResponse,
  AdminRoleListResponse,
} from './organizations.types.js';

export function toOrganizationResponse(access: MemberAccess): OrganizationResponse {
  const { id, kind, name, logoUrl, createdBy, createdAt, updatedAt } =
    access.organization.toState();
  const { name: roleName } = access.role.toState();
  return {
    id,
    kind,
    name,
    logoUrl,
    createdBy,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    membershipId: access.membership.id,
    role: { id: access.role.id, name: roleName },
    permissions: access.role.permissions,
  };
}

// An organization as an application's backend reads it, without a person (`organizations.read`).
export function toDirectoryOrganizationResponse(
  organization: Organization,
): DirectoryOrganizationResponse {
  const { id, kind, name, logoUrl, createdBy, createdAt, updatedAt } = organization.toState();
  return {
    id,
    kind,
    name,
    logoUrl,
    createdBy,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toDirectoryAccountOrganization({
  organization,
  membership,
  role,
}: MemberAccess): DirectoryAccountOrganizationsResponse['items'][number] {
  const { id, kind, name, logoUrl } = organization.toState();
  return {
    organization: { id, kind, name, logoUrl },
    membershipId: membership.id,
    role: { id: role.id, name: role.toState().name },
    permissions: role.permissions,
    joinedAt: membership.toState().createdAt.toISOString(),
  };
}

export function toDirectoryAccountOrganizations(
  accesses: MemberAccess[],
): DirectoryAccountOrganizationsResponse['items'] {
  return accesses.map(toDirectoryAccountOrganization);
}

function toAdminOrganizationResponse({
  organization,
  owner,
  memberCount,
  commerce,
}: AdminOrganizationItem): AdminOrganizationListResponse['items'][number] {
  const { id, kind, name, logoUrl, createdAt } = organization.toState();
  return {
    id,
    kind,
    name,
    logoUrl,
    owner,
    memberCount,
    createdAt: createdAt.toISOString(),
    commerce,
  };
}

export function toAdminOrganizationListResponse(
  page: OrganizationPage,
): AdminOrganizationListResponse {
  return {
    items: page.items.map((item) => toAdminOrganizationResponse(item)),
    pageInfo: { nextCursor: page.next },
  };
}

export function toAdminOrganizationDetailResponse(
  detail: AdminOrganizationDetail,
): AdminOrganizationDetailResponse {
  return Object.assign(toAdminOrganizationResponse(detail), {
    membersByRole: detail.membersByRole,
    revenue: detail.revenue,
  });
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

// A member as an application's backend reads it, with what they may do (#474).
export function toDirectoryMemberResponse(
  view: MemberView,
): DirectoryMemberListResponse['items'][number] {
  return { ...toMemberResponse(view), permissions: view.role.permissions };
}

// Admin: a role with how many members hold it (#219).
export function toAdminRoleResponse(view: RoleView): AdminRoleListResponse['items'][number] {
  return { ...toRoleResponse(view.role), memberCount: view.memberCount };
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
  const { updatedAt, ...state } = settings.toState();
  return { ...state, updatedAt: updatedAt?.toISOString() ?? null };
}

export function toInvitationResponse(view: InvitationView): InvitationResponse {
  const state = view.invitation.toState();
  return {
    id: state.id,
    organization: { id: state.organizationId, name: view.organizationName },
    email: state.email,
    role: { id: view.role.id, name: view.role.toState().name },
    status: view.status,
    invitedBy: { accountId: state.invitedBy, firstName: view.inviterName },
    expiresAt: state.expiresAt.toISOString(),
    respondedAt: state.respondedAt?.toISOString() ?? null,
    createdAt: state.createdAt.toISOString(),
  };
}

export function toAccessRequestResponse(view: AccessRequestView): AccessRequestResponse {
  const state = view.request.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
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

export function invitationNotFound(): HttpError {
  return new HttpError(404, ORGANIZATIONS_ERROR_CODES.invitationNotFound, 'Invitation not found');
}

export function accessRequestNotFound(): HttpError {
  return new HttpError(
    404,
    ORGANIZATIONS_ERROR_CODES.accessRequestNotFound,
    'Access request not found',
  );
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
  if (error instanceof ImageFormatUnsupportedError) {
    return new HttpError(422, ORGANIZATIONS_ERROR_CODES.logoFormatUnsupported, error.message);
  }
  if (error instanceof ImageTooLargeError) {
    return new HttpError(413, ORGANIZATIONS_ERROR_CODES.payloadTooLarge, error.message);
  }
  if (error instanceof OrganizationLogoNotFoundError) {
    return new HttpError(404, ORGANIZATIONS_ERROR_CODES.logoNotFound, error.message);
  }
  if (error instanceof AccountNotFoundError) {
    return new HttpError(404, ORGANIZATIONS_ERROR_CODES.accountNotFound, error.message);
  }
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  if (error instanceof OwnerRequiredError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.ownerRequired, error.message);
  }
  if (error instanceof OrganizationExportTooLargeError) {
    return new HttpError(422, ORGANIZATIONS_ERROR_CODES.exportTooLarge, error.message, {
      details: { maxRows: error.maxRows },
    });
  }
  if (error instanceof OrganizationHasActiveSubscriptionsError) {
    return new HttpError(
      409,
      ORGANIZATIONS_ERROR_CODES.organizationHasActiveSubscriptions,
      error.message,
    );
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
  if (error instanceof AlreadyMemberError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.alreadyMember, error.message);
  }
  if (error instanceof InvitationNotFoundError) {
    return invitationNotFound();
  }
  if (error instanceof InvitationNotPendingError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.invitationNotPending, error.message, {
      details: { status: error.status },
    });
  }
  if (error instanceof InvitationEmailMismatchError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.invitationEmailMismatch, error.message);
  }
  if (error instanceof EmailNotVerifiedError) {
    return new HttpError(403, ORGANIZATIONS_ERROR_CODES.emailNotVerified, error.message);
  }
  if (error instanceof InvitationsNotConfiguredError) {
    return new HttpError(422, ORGANIZATIONS_ERROR_CODES.invitationsNotConfigured, error.message);
  }
  if (error instanceof AccessRequestNotFoundError) {
    return accessRequestNotFound();
  }
  if (error instanceof AccessRequestNotPendingError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.accessRequestNotPending, error.message, {
      details: { status: error.status },
    });
  }
  if (error instanceof AccessRequestsNotConfiguredError) {
    return new HttpError(422, ORGANIZATIONS_ERROR_CODES.accessRequestsNotConfigured, error.message);
  }
  if (error instanceof OrganizationConversionRequiredError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.conversionRequired, error.message);
  }
  if (error instanceof OrganizationAlreadyTeamError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.alreadyTeam, error.message);
  }
  if (error instanceof PersonalOrganizationExistsError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.personalOrganizationExists, error.message);
  }
  if (error instanceof OrganizationKindDisabledError) {
    return new HttpError(409, ORGANIZATIONS_ERROR_CODES.organizationKindDisabled, error.message, {
      details: { kind: error.kind },
    });
  }
  if (error instanceof OrganizationsInvalidError) {
    return new HttpError(400, ORGANIZATIONS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

// An account's organizations for the admin (#216).
export function toAccountOrganizationsResponse(
  accesses: MemberAccess[],
): AccountOrganizationsResponse {
  return {
    items: accesses.map(({ organization, membership, role }) => {
      const { id, kind, name, logoUrl } = organization.toState();
      return {
        organization: { id, kind, name, logoUrl },
        role: { id: role.id, name: role.toState().name },
        joinedAt: membership.toState().createdAt.toISOString(),
      };
    }),
  };
}

export function toActivityListResponse(page: ActivityPage): ActivityListResponse {
  return {
    items: page.items.map((entry) => ({
      id: entry.id,
      category: entry.category,
      type: entry.type,
      occurredAt: entry.occurredAt.toISOString(),
      data: entry.data,
    })),
    pageInfo: { nextCursor: page.nextCursor },
  };
}

export function toAdminMemberListResponse(page: AdminMemberPage): AdminMemberListResponse {
  return {
    items: page.items.map(({ membership, email }) => {
      const { id, accountId, roleId, createdAt } = membership.toState();
      return { membershipId: id, accountId, email, roleId, joinedAt: createdAt.toISOString() };
    }),
    pageInfo: { nextCursor: page.nextCursor },
  };
}

// The admin's export of organizations (#532). MRR per currency, in minor units: `EUR 2900`.
export function toOrganizationsCsv(items: AdminOrganizationItem[]): string {
  return toCsv(
    ORGANIZATION_CSV_COLUMNS,
    items.map(({ organization, owner, memberCount, commerce }) => {
      const state = organization.toState();
      return [
        state.id,
        state.kind,
        state.name,
        owner?.email ?? null,
        memberCount,
        state.createdAt.toISOString(),
        commerce.status,
        commerce.primaryProduct?.key ?? null,
        commerce.mrr.map((entry) => `${entry.currency} ${entry.amount}`).join('; ') || null,
      ];
    }),
  );
}
