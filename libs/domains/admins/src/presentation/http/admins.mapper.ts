import { type AuditTrailDetails, HttpError } from '@pilo/http';
import type {
  AdminKeyCreator,
  ListedAdminKey,
  ListedPrincipalAdminKey,
  AdminApplication,
  ApplicationGroupDetails,
  AuthenticatedAdmin,
  DeletedApplication,
  DeletedPrincipal,
  ListedPrincipalApplication,
  MovedApplication,
  OpenedAdminSession,
} from '../../application/admins.types.js';
import type { Admin } from '../../domain/admin.js';
import type { AdminKey } from '../../domain/admin-key.js';
import type { ApplicationGroupState } from '../../domain/admins.types.js';
import {
  AdminKeyGrantTakenError,
  AdminKeyInvalidError,
  AdminKeyNotFoundError,
  AdminKeyScopeNotGrantableError,
  AdminCredentialsInvalidError,
  AdminEmailTakenError,
  AdminInvalidError,
  AdminLastOwnerError,
  AdminNotFoundError,
  AdminPasswordInvalidError,
  AdminSetupClosedError,
  AdminSetupTokenInvalidError,
  ApplicationDefaultError,
  ApplicationDeletionBlockedError,
  ApplicationGroupedError,
  ApplicationGroupNotEmptyError,
  ApplicationGroupNotFoundError,
  ApplicationGroupSoleOwnerError,
  ApplicationGroupWithoutOwnerError,
  ApplicationLastOwnerError,
  ApplicationNotFoundError,
  ApplicationSlugReservedError,
  ApplicationSlugTakenError,
  PrincipalNotFoundError,
  PrincipalSoleOwnerError,
} from '../../domain/errors.js';
import { adminKeyScopesFor } from './admin-key-scopes.js';
import { ADMIN_ERROR_CODES } from './admins.constants.js';
import type {
  AdminKeyResponse,
  AdminKeyStatus,
  PrincipalAdminKeyResponse,
  AdminMeResponse,
  AdminResponse,
  AdminSessionResponse,
  GroupDetailsResponse,
  GroupResponse,
  MovedApplicationResponse,
  PrincipalApplicationsResponse,
} from './admins.types.js';

// An admin key as listed (ADR-024 § 7): never its hash. What it may use is its scopes within
// `usableWithin`, what its creator's role in the application lets a key use now (null once they
// hold no role there); nothing for a key that is not usable.
export function toAdminKeyResponse(
  adminKey: AdminKey,
  creator: AdminKeyCreator | null,
  usableWithin: readonly string[] | null,
  now: Date,
): AdminKeyResponse {
  const { id, name, prefix, scopes, createdAt, expiresAt, lastUsedAt, revokedAt, origin } =
    adminKey.toState();
  const status: AdminKeyStatus = !adminKey.isActive
    ? 'revoked'
    : !adminKey.isUsableAt(now)
      ? 'expired'
      : usableWithin === null
        ? 'creator_removed'
        : 'active';
  return {
    id,
    name,
    prefix,
    scopes,
    usableScopes:
      status === 'active' && usableWithin !== null ? adminKey.scopesWithin(usableWithin) : [],
    status,
    createdBy: creator,
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt?.toISOString() ?? null,
    lastUsedAt: lastUsedAt?.toISOString() ?? null,
    revokedAt: revokedAt?.toISOString() ?? null,
    origin,
  };
}

// A key of the list, with its creator's role there now.
export function toListedAdminKeyResponse(listed: ListedAdminKey, now: Date): AdminKeyResponse {
  const { adminKey, creator, creatorRole } = listed;
  return toAdminKeyResponse(
    adminKey,
    creator,
    creatorRole === null ? null : adminKeyScopesFor(creatorRole),
    now,
  );
}

// A key the operator made for a principal (ADR-030 § 3), with its application. Its creator is
// the principal, who holds a role there now: listed keys are of their applications only.
export function toPrincipalAdminKeyResponse(
  listed: ListedPrincipalAdminKey,
  now: Date,
): PrincipalAdminKeyResponse {
  const { adminKey, applicationId, creator, grantableScopes } = listed;
  return {
    ...toAdminKeyResponse(adminKey, creator, grantableScopes, now),
    applicationId,
    grantId: adminKey.toState().grantId,
  };
}

// The admin a session stands for, as the guard and the audit see it.
export function toAuthenticatedAdmin(opened: OpenedAdminSession): AuthenticatedAdmin {
  const { id, email, name } = opened.admin.toState();
  return {
    id,
    email,
    name,
    sessionId: opened.session.id,
    sessionExpiresAt: opened.session.expiresAt,
    csrfToken: opened.csrfToken,
  };
}

// Who is signed in, without a role: theirs is per application (toAdminMeResponse).
export function toAdminSessionResponse(admin: AuthenticatedAdmin): AdminSessionResponse {
  return {
    admin: { id: admin.id, email: admin.email, name: admin.name },
    csrfToken: admin.csrfToken,
    expiresAt: admin.sessionExpiresAt.toISOString(),
  };
}

// The signed-in person and their applications (#326).
export function toAdminMeResponse(
  admin: AuthenticatedAdmin,
  applications: AdminApplication[],
): AdminMeResponse {
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    applications: applications.map(({ id, slug, name, role, isDefault }) => ({
      id,
      slug,
      name,
      role,
      default: isDefault,
    })),
  };
}

// What the console lists of an admin: never their password hash.
export function toAdminResponse(admin: Admin): AdminResponse {
  const { id, email, name, role, createdAt, lastSignedInAt } = admin.toState();
  return {
    id,
    email,
    name,
    role,
    createdAt: createdAt.toISOString(),
    lastSignedInAt: lastSignedInAt?.toISOString() ?? null,
  };
}

// A person's applications, as the operator lists them (ADR-022 § 5).
export function toPrincipalApplicationsResponse(
  applications: ListedPrincipalApplication[],
): PrincipalApplicationsResponse {
  return {
    items: applications.map(({ id, slug, name, role, soleOwner, createdAt, group }) => ({
      id,
      slug,
      name,
      role,
      soleOwner,
      createdAt: createdAt.toISOString(),
      group: group === null ? null : { externalId: group },
    })),
  };
}

// A group, as the operator named it (ADR-022 § 9): never the instance's own id for it.
export function toGroupResponse(group: ApplicationGroupState): GroupResponse {
  return {
    externalId: group.externalId,
    name: group.name,
    createdAt: group.createdAt.toISOString(),
    updatedAt: group.updatedAt.toISOString(),
  };
}

export function toGroupDetailsResponse(details: ApplicationGroupDetails): GroupDetailsResponse {
  return {
    ...toGroupResponse(details.group),
    applications: details.applications.map(({ id, slug, name, createdAt }) => ({
      id,
      slug,
      name,
      createdAt: createdAt.toISOString(),
    })),
    principalCount: details.principals,
    ownerCount: details.owners,
  };
}

export function toMovedApplicationResponse(moved: MovedApplication): MovedApplicationResponse {
  return {
    id: moved.id,
    slug: moved.slug,
    name: moved.name,
    group: moved.group === null ? null : { externalId: moved.group },
  };
}

// What the security audit log keeps of a moved application: where from, where to, and how much
// the move removed or kept, never who.
export function toApplicationMoveAudit(moved: MovedApplication): AuditTrailDetails {
  return {
    slug: moved.slug,
    previousGroup: moved.previousGroup,
    rolesRemoved: moved.rolesRemoved,
    principalsRemoved: moved.principalsRemoved,
    ownersKept: moved.ownersKept,
  };
}

// What the security audit log keeps of a deleted application: its slug and how much was removed,
// never a row's content.
export function toApplicationDeletionAudit(deleted: DeletedApplication): AuditTrailDetails {
  const tables = Object.entries(deleted.rows).toSorted(([a], [b]) => a.localeCompare(b));
  return {
    slug: deleted.slug,
    rowsRemoved: tables.reduce((total, [, rows]) => total + rows, 0),
    rowsByTable: tables.map(([table, rows]) => `${table}: ${rows}`),
    jobsRemoved: deleted.jobs,
    principalsRemoved: deleted.principals,
  };
}

// What the security audit log keeps of a removed person: how much went with them.
export function toPrincipalDeletionAudit(deleted: DeletedPrincipal): AuditTrailDetails {
  return {
    adminId: deleted.adminId,
    applicationsRemoved: deleted.applications,
    sessionsRemoved: deleted.sessions,
    signInTokensRemoved: deleted.signInTokens,
  };
}

export function toAdminsHttpError(error: unknown): unknown {
  if (error instanceof AdminKeyGrantTakenError) {
    return new HttpError(409, ADMIN_ERROR_CODES.adminKeyGrantTaken, error.message);
  }
  if (error instanceof AdminKeyNotFoundError) {
    return new HttpError(404, ADMIN_ERROR_CODES.adminKeyNotFound, error.message);
  }
  if (error instanceof AdminKeyScopeNotGrantableError) {
    return new HttpError(403, ADMIN_ERROR_CODES.insufficientScope, error.message);
  }
  if (error instanceof AdminKeyInvalidError) {
    return new HttpError(400, ADMIN_ERROR_CODES.invalidRequest, error.message);
  }
  if (error instanceof ApplicationNotFoundError) {
    return new HttpError(404, ADMIN_ERROR_CODES.applicationNotFound, error.message);
  }
  if (error instanceof PrincipalNotFoundError) {
    return new HttpError(404, ADMIN_ERROR_CODES.principalNotFound, error.message);
  }
  if (error instanceof ApplicationSlugTakenError) {
    return new HttpError(409, ADMIN_ERROR_CODES.applicationSlugTaken, error.message);
  }
  // Before the rule it specializes (ApplicationLastOwnerError).
  if (error instanceof PrincipalSoleOwnerError) {
    return new HttpError(409, ADMIN_ERROR_CODES.principalSoleOwner, error.message, {
      details: {
        applications: error.applications.map(({ id, slug, name }) => ({ id, slug, name })),
      },
    });
  }
  if (error instanceof ApplicationLastOwnerError) {
    return new HttpError(409, ADMIN_ERROR_CODES.applicationLastOwner, error.message);
  }
  if (error instanceof ApplicationGroupNotFoundError) {
    return new HttpError(404, ADMIN_ERROR_CODES.groupNotFound, error.message);
  }
  if (error instanceof ApplicationGroupedError) {
    return new HttpError(409, ADMIN_ERROR_CODES.applicationGrouped, error.message);
  }
  if (error instanceof ApplicationGroupNotEmptyError) {
    return new HttpError(409, ADMIN_ERROR_CODES.groupNotEmpty, error.message);
  }
  if (error instanceof ApplicationGroupSoleOwnerError) {
    return new HttpError(409, ADMIN_ERROR_CODES.groupSoleOwner, error.message);
  }
  if (error instanceof ApplicationGroupWithoutOwnerError) {
    return new HttpError(409, ADMIN_ERROR_CODES.groupHasNoOwner, error.message);
  }
  if (error instanceof ApplicationDefaultError) {
    return new HttpError(409, ADMIN_ERROR_CODES.applicationDefault, error.message);
  }
  if (error instanceof ApplicationDeletionBlockedError) {
    return new HttpError(409, ADMIN_ERROR_CODES.applicationDeletionBlocked, error.message);
  }
  if (error instanceof ApplicationSlugReservedError) {
    return new HttpError(422, ADMIN_ERROR_CODES.applicationSlugReserved, error.message);
  }
  if (error instanceof AdminNotFoundError) {
    return new HttpError(404, ADMIN_ERROR_CODES.notFound, error.message);
  }
  if (error instanceof AdminEmailTakenError) {
    return new HttpError(409, ADMIN_ERROR_CODES.emailTaken, error.message);
  }
  if (error instanceof AdminLastOwnerError) {
    return new HttpError(409, ADMIN_ERROR_CODES.lastOwner, error.message);
  }
  if (error instanceof AdminPasswordInvalidError) {
    return new HttpError(403, ADMIN_ERROR_CODES.passwordInvalid, error.message);
  }
  if (error instanceof AdminCredentialsInvalidError) {
    return new HttpError(401, ADMIN_ERROR_CODES.credentialsInvalid, error.message);
  }
  if (error instanceof AdminSetupTokenInvalidError) {
    return new HttpError(401, ADMIN_ERROR_CODES.setupTokenInvalid, error.message);
  }
  if (error instanceof AdminSetupClosedError) {
    return new HttpError(409, ADMIN_ERROR_CODES.setupClosed, error.message);
  }
  if (error instanceof AdminInvalidError) {
    return new HttpError(400, ADMIN_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}
