export class ProjectsInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectsInvalidError';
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

export class OrganizationNotFoundError extends Error {
  constructor() {
    super('Organization not found');
    this.name = 'OrganizationNotFoundError';
  }
}

// Also raised when the person cannot see the project: its existence is not disclosed.
export class ProjectNotFoundError extends Error {
  constructor() {
    super('Project not found');
    this.name = 'ProjectNotFoundError';
  }
}

export class PermissionDeniedError extends Error {
  constructor(readonly permission: string) {
    super(`Permission "${permission}" is required`);
    this.name = 'PermissionDeniedError';
  }
}

export class ProjectMemberNotFoundError extends Error {
  constructor() {
    super('Project member not found');
    this.name = 'ProjectMemberNotFoundError';
  }
}

export class AlreadyProjectMemberError extends Error {
  constructor() {
    super('This person is already a member of the project');
    this.name = 'AlreadyProjectMemberError';
  }
}

export class NotOrganizationMemberError extends Error {
  constructor() {
    super('Only members of the organization can be added directly; invite other people');
    this.name = 'NotOrganizationMemberError';
  }
}

export class RoleNotFoundError extends Error {
  constructor() {
    super('Project role not found');
    this.name = 'RoleNotFoundError';
  }
}

export class AlreadyHasAccessError extends Error {
  constructor() {
    super('This person can already see the project');
    this.name = 'AlreadyHasAccessError';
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

export class InvitationsNotConfiguredError extends Error {
  constructor() {
    super('Project invitations are not configured on this instance (invitationUrlTemplate)');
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
    super('Project access requests are not configured on this instance (accessRequestUrlTemplate)');
    this.name = 'AccessRequestsNotConfiguredError';
  }
}

// Sharing a project invites someone: the PERSONAL organization becomes a team first.
export class OrganizationConversionRequiredError extends Error {
  constructor() {
    super('This project belongs to a personal organization: convert it to a team first');
    this.name = 'OrganizationConversionRequiredError';
  }
}
