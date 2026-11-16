import { HttpError } from '@pilo-platform/http';
import type { AuthenticatedAdmin, OpenedAdminSession } from '../../application/admins.types.js';
import {
  AdminCredentialsInvalidError,
  AdminInvalidError,
  AdminSetupClosedError,
  AdminSetupTokenInvalidError,
} from '../../domain/errors.js';
import { ADMIN_ERROR_CODES } from './admins.constants.js';
import type { AdminSessionResponse } from './admins.types.js';

// The admin a session stands for, as the guard and the audit see it.
export function toAuthenticatedAdmin(opened: OpenedAdminSession): AuthenticatedAdmin {
  const { id, email, name, role } = opened.admin.toState();
  return {
    id,
    email,
    name,
    role,
    sessionId: opened.session.id,
    sessionExpiresAt: opened.session.expiresAt,
    csrfToken: opened.csrfToken,
  };
}

export function toAdminSessionResponse(admin: AuthenticatedAdmin): AdminSessionResponse {
  return {
    admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
    csrfToken: admin.csrfToken,
    expiresAt: admin.sessionExpiresAt.toISOString(),
  };
}

export function toAdminsHttpError(error: unknown): unknown {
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
