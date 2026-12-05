import { ID_PATTERN } from '@pilo/ids';
import {
  ACCESS_REQUEST_ID_PREFIX,
  ACTIVITY_ID_PREFIX,
  INVITATION_ID_PREFIX,
  MEMBERSHIP_ID_PREFIX,
  ORGANIZATION_ID_PREFIX,
  ROLE_ID_PREFIX,
} from '../../domain/organizations.constants.js';
import { organizationNotFound } from './organizations.mapper.js';

function hasPrefix(id: string, prefix: string): boolean {
  return id.startsWith(`${prefix}_`) && ID_PATTERN.test(id);
}

export function isOrganizationId(id: string): boolean {
  return hasPrefix(id, ORGANIZATION_ID_PREFIX);
}

export function isMembershipId(id: string): boolean {
  return hasPrefix(id, MEMBERSHIP_ID_PREFIX);
}

export function isRoleId(id: string): boolean {
  return id.startsWith(`${ROLE_ID_PREFIX}_`);
}

export function isInvitationId(id: string): boolean {
  return hasPrefix(id, INVITATION_ID_PREFIX);
}

export function isAccessRequestId(id: string): boolean {
  return hasPrefix(id, ACCESS_REQUEST_ID_PREFIX);
}

export function isActivityId(id: string): boolean {
  return hasPrefix(id, ACTIVITY_ID_PREFIX);
}

// Malformed ids are not found, like unknown ones.
export function assertOrganizationId(id: string): void {
  if (!isOrganizationId(id)) {
    throw organizationNotFound();
  }
}
