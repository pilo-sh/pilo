import type { OrganizationKind } from './organizations.types.js';

export class OrganizationsInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrganizationsInvalidError';
  }
}

export class PersonNotAuthenticatedError extends Error {
  constructor() {
    super('The session is invalid or has expired');
    this.name = 'PersonNotAuthenticatedError';
  }
}

export class AccessPendingError extends Error {
  constructor() {
    super('This account is on the waitlist: access is not granted yet');
    this.name = 'AccessPendingError';
  }
}

// Also raised when the person is not a member: an organization's existence is not disclosed.
export class OrganizationNotFoundError extends Error {
  constructor() {
    super('Organization not found');
    this.name = 'OrganizationNotFoundError';
  }
}

export class PermissionDeniedError extends Error {
  constructor(readonly permission: string) {
    super(`Permission "${permission}" is required`);
    this.name = 'PermissionDeniedError';
  }
}

// The admin asked about an account that does not exist.
export class AccountNotFoundError extends Error {
  constructor() {
    super('Account not found');
    this.name = 'AccountNotFoundError';
  }
}

export class MembershipNotFoundError extends Error {
  constructor() {
    super('Member not found');
    this.name = 'MembershipNotFoundError';
  }
}

export class LastOwnerError extends Error {
  constructor() {
    super('An organization keeps at least one owner');
    this.name = 'LastOwnerError';
  }
}

export class RoleNotFoundError extends Error {
  constructor() {
    super('Role not found');
    this.name = 'RoleNotFoundError';
  }
}

export class RoleProtectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoleProtectedError';
  }
}

export class RoleInUseError extends Error {
  constructor() {
    super('This role is still assigned: reassign its members first');
    this.name = 'RoleInUseError';
  }
}

export class RoleNameTakenError extends Error {
  constructor() {
    super('A role with this name already exists in this scope');
    this.name = 'RoleNameTakenError';
  }
}

export class OwnerRequiredError extends Error {
  constructor() {
    super('Only an owner can give, change or remove the owner role');
    this.name = 'OwnerRequiredError';
  }
}

export class AlreadyMemberError extends Error {
  constructor() {
    super('This person is already a member of the organization');
    this.name = 'AlreadyMemberError';
  }
}

export class InvitationNotFoundError extends Error {
  constructor() {
    super('Invitation not found');
    this.name = 'InvitationNotFoundError';
  }
}

export class InvitationNotPendingError extends Error {
  constructor(readonly status: string) {
    super(`This invitation is ${status}`);
    this.name = 'InvitationNotPendingError';
  }
}

export class InvitationEmailMismatchError extends Error {
  constructor() {
    super('This invitation was sent to another email address');
    this.name = 'InvitationEmailMismatchError';
  }
}

// Without the link, only a verified email address proves an invitation was sent to this person.
export class EmailNotVerifiedError extends Error {
  constructor() {
    super('Verify your email address before accepting an invitation without its link');
    this.name = 'EmailNotVerifiedError';
  }
}

export class InvitationsNotConfiguredError extends Error {
  constructor() {
    super('Invitations are not configured on this instance (invitationUrlTemplate)');
    this.name = 'InvitationsNotConfiguredError';
  }
}

export class AccessRequestNotFoundError extends Error {
  constructor() {
    super('Access request not found');
    this.name = 'AccessRequestNotFoundError';
  }
}

export class AccessRequestNotPendingError extends Error {
  constructor(readonly status: string) {
    super(`This access request is ${status}`);
    this.name = 'AccessRequestNotPendingError';
  }
}

export class AccessRequestsNotConfiguredError extends Error {
  constructor() {
    super('Access requests are not configured on this instance (accessRequestUrlTemplate)');
    this.name = 'AccessRequestsNotConfiguredError';
  }
}

// Inviting, sharing or naming needs a TEAM: the owner converts the PERSONAL organization first.
export class OrganizationConversionRequiredError extends Error {
  constructor() {
    super('This is a personal organization: convert it to a team first');
    this.name = 'OrganizationConversionRequiredError';
  }
}

export class OrganizationAlreadyTeamError extends Error {
  constructor() {
    super('This organization is already a team');
    this.name = 'OrganizationAlreadyTeamError';
  }
}

export class PersonalOrganizationExistsError extends Error {
  constructor() {
    super('This account already has a personal organization');
    this.name = 'PersonalOrganizationExistsError';
  }
}

export class OrganizationKindDisabledError extends Error {
  constructor(readonly kind: OrganizationKind) {
    super(`${kind} organizations are not enabled on this instance`);
    this.name = 'OrganizationKindDisabledError';
  }
}

// Not a PNG, JPEG or WebP image Pilo can read: SVG and every other format are refused (ADR-026).
export class OrganizationLogoNotFoundError extends Error {
  constructor() {
    super('Logo not found');
    this.name = 'OrganizationLogoNotFoundError';
  }
}

// An organization with a running paid subscription is not deleted (#512): cancel it first.
export class OrganizationHasActiveSubscriptionsError extends Error {
  constructor() {
    super('The organization has a running paid subscription: cancel it first');
    this.name = 'OrganizationHasActiveSubscriptionsError';
  }
}

// The admin's CSV export of organizations is capped (#532): narrow it with the filters.
export class OrganizationExportTooLargeError extends Error {
  constructor(readonly maxRows: number) {
    super(`The export holds more than ${maxRows} organizations: narrow it`);
    this.name = 'OrganizationExportTooLargeError';
  }
}
