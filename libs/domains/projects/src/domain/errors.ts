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
