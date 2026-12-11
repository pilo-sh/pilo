import { APPLICATION_GROUP_NAME_MAX_LENGTH, EXTERNAL_ID_PATTERN } from './admins.constants.js';
import type { AdminRole } from './admins.types.js';
import { AdminInvalidError } from './errors.js';
import { isSoleOwner } from './principal.js';

// The operator's id for a group (ADR-022 § 9), in the format of its id for a person.
export function assertGroupExternalId(externalId: string): void {
  if (!EXTERNAL_ID_PATTERN.test(externalId)) {
    throw new AdminInvalidError('Invalid group id');
  }
}

// The display copy of a group's name: none when the operator gives none.
export function applicationGroupName(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const name = value.trim();
  if (name.length === 0 || name.length > APPLICATION_GROUP_NAME_MAX_LENGTH) {
    throw new AdminInvalidError(
      `A group name has 1 to ${APPLICATION_GROUP_NAME_MAX_LENGTH} characters`,
    );
  }
  return name;
}

// "A group that holds applications keeps an owner", said once: somebody with this role in a
// group that counts this many owners and holds this many applications is neither demoted nor
// removed (ApplicationGroupSoleOwnerError). A group without any application may lose its owners:
// nothing is administered through it.
export function isGroupSoleOwner(
  role: AdminRole | null,
  owners: number,
  applications: number,
): boolean {
  return applications > 0 && isSoleOwner(role, owners);
}
