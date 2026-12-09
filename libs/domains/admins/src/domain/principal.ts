import { normalizeAdminEmail } from './admin.js';
import {
  ADMIN_EMAIL_MAX_LENGTH,
  ADMIN_NAME_MAX_LENGTH,
  ADMIN_ROLES,
  EXTERNAL_ID_PATTERN,
} from './admins.constants.js';
import type { AdminRole, PrincipalProfile } from './admins.types.js';
import { AdminInvalidError } from './errors.js';

export function assertExternalId(externalId: string): void {
  if (!EXTERNAL_ID_PATTERN.test(externalId)) {
    throw new AdminInvalidError('Invalid external id');
  }
}

export function assertAdminRole(role: AdminRole): void {
  if (!ADMIN_ROLES.includes(role)) {
    throw new AdminInvalidError('Unknown admin role');
  }
}

// What the instance keeps of a person the operator manages (ADR-022 § 4), normalized like an
// admin's own email and name.
export function principalProfile(input: PrincipalProfile): PrincipalProfile {
  assertExternalId(input.externalId);
  const email = normalizeAdminEmail(input.email);
  const name = input.name.trim();
  if (!email.includes('@') || email.length > ADMIN_EMAIL_MAX_LENGTH) {
    throw new AdminInvalidError('Invalid email address');
  }
  if (name.length === 0 || name.length > ADMIN_NAME_MAX_LENGTH) {
    throw new AdminInvalidError(`A name has 1 to ${ADMIN_NAME_MAX_LENGTH} characters`);
  }
  return { externalId: input.externalId, email, name };
}
