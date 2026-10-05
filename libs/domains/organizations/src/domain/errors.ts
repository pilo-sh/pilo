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
