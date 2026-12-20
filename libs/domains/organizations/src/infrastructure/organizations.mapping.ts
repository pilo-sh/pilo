import { AccessRequest } from '../domain/access-request.js';
import { Invitation } from '../domain/invitation.js';
import { Membership } from '../domain/membership.js';
import { Organization } from '../domain/organization.js';
import type {
  AccessRequestStatus,
  BuiltInRoleKey,
  StoredInvitationStatus,
} from '../domain/organizations.types.js';
import { Role } from '../domain/role.js';
import type { RoleScope } from '../domain/organizations.types.js';
import type {
  AccessRequestRow,
  InvitationRow,
  MembershipRow,
  OrganizationRow,
  RoleRow,
} from './organizations.types.js';

// The application a row belongs to stays in persistence (#324): the domain never sees it.

export function toOrganization({
  applicationId: _applicationId,
  ...row
}: OrganizationRow): Organization {
  return Organization.restore(row);
}

export function toMembership({ applicationId: _applicationId, ...row }: MembershipRow): Membership {
  return Membership.restore(row);
}

// `customOfApplication`: what `CUSTOM_PERMISSIONS_OF_APPLICATION` selected, for the owner (#473).
export function toRole(
  { applicationId: _applicationId, ...row }: RoleRow,
  customOfApplication: readonly string[] = [],
): Role {
  return Role.restore(
    {
      ...row,
      key: row.key as BuiltInRoleKey | null,
      scope: row.scope as RoleScope,
    },
    customOfApplication,
  );
}

export function toInvitation({ applicationId: _applicationId, ...row }: InvitationRow): Invitation {
  return Invitation.restore({ ...row, status: row.status as StoredInvitationStatus });
}

export function toAccessRequest({
  applicationId: _applicationId,
  ...row
}: AccessRequestRow): AccessRequest {
  return AccessRequest.restore({ ...row, status: row.status as AccessRequestStatus });
}
