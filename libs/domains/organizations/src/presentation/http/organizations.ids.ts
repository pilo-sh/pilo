import { ID_PATTERN } from '@pilo-platform/ids';
import {
  MEMBERSHIP_ID_PREFIX,
  ORGANIZATION_ID_PREFIX,
  ROLE_ID_PREFIX,
} from '../../domain/organizations.constants.js';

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
