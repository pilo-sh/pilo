import { HttpError } from '@pilo/http';
import type {
  AdminApplication,
  AuthenticatedAdmin,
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
} from '../../domain/errors.js';
import { ADMIN_ERROR_CODES } from './admins.constants.js';
import type { AdminMeResponse, AdminResponse, AdminSessionResponse } from './admins.types.js';

// The admin a session stands for, as the guard and the audit see it.
export function toAuthenticatedAdmin(opened: OpenedAdminSession): AuthenticatedAdmin {
  const { id, email, name, role, passwordHash } = opened.admin.toState();
  return {
    id,
    email,
    name,
    role,
    sessionId: opened.session.id,
    sessionExpiresAt: opened.session.expiresAt,
    csrfToken: opened.csrfToken,
    passwordSignIn: passwordHash !== null,
  };
}

export function toAdminSessionResponse(admin: AuthenticatedAdmin): AdminSessionResponse {
  return {
    admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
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
    passwordSignIn: admin.passwordSignIn,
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

export function toAdminsHttpError(error: unknown): unknown {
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
