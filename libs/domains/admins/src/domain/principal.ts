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

// The display copy of a person's email (ADR-022 § 4), normalized like an admin's own: it only has
// to look like an address, and collides with nobody's.
export function principalEmail(value: string): string {
  const email = normalizeAdminEmail(value);
  if (!email.includes('@') || email.length > ADMIN_EMAIL_MAX_LENGTH) {
    throw new AdminInvalidError('Invalid email address');
  }
  return email;
}

export function principalName(value: string): string {
  const name = value.trim();
  if (name.length === 0 || name.length > ADMIN_NAME_MAX_LENGTH) {
    throw new AdminInvalidError(`A name has 1 to ${ADMIN_NAME_MAX_LENGTH} characters`);
  }
  return name;
}

// What the instance keeps of a person the operator manages (ADR-022 § 4), normalized like an
// admin's own email and name.
export function principalProfile(input: PrincipalProfile): PrincipalProfile {
  assertExternalId(input.externalId);
  return {
    externalId: input.externalId,
    email: principalEmail(input.email),
    name: principalName(input.name),
  };
}

// "An application keeps an owner", said once: somebody with this role in an application that
// counts this many owners is its only owner. They are neither demoted nor removed
// (ApplicationLastOwnerError), and it is what an operator is told of them beforehand (#411).
export function isSoleOwner(role: AdminRole | null, owners: number): boolean {
  return role === 'owner' && owners <= 1;
}
