import { type AuditTrailDetails, HttpError } from '@pilo/http';
import type {
  AdminApplication,
  AuthenticatedAdmin,
  DeletedApplication,
  DeletedPrincipal,
  ListedPrincipalApplication,
  OpenedAdminSession,
} from '../../application/admins.types.js';
import type { Admin } from '../../domain/admin.js';
import {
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
  ApplicationLastOwnerError,
  ApplicationNotFoundError,
  ApplicationSlugReservedError,
  ApplicationSlugTakenError,
  PrincipalNotFoundError,
  PrincipalSoleOwnerError,
} from '../../domain/errors.js';
import { ADMIN_ERROR_CODES } from './admins.constants.js';
import type {
  AdminMeResponse,
  AdminResponse,
  AdminSessionResponse,
  PrincipalApplicationsResponse,
} from './admins.types.js';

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
    items: applications.map(({ id, slug, name, role, soleOwner, createdAt }) => ({
      id,
      slug,
      name,
      role,
      soleOwner,
      createdAt: createdAt.toISOString(),
    })),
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
