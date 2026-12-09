import type { SoleOwnerApplication } from './admins.types.js';

export class AdminInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminInvalidError';
  }
}

// Unknown email or wrong password: the answer never says which.
export class AdminCredentialsInvalidError extends Error {
  constructor() {
    super('Invalid email or password');
    this.name = 'AdminCredentialsInvalidError';
  }
}

// The instance already has an admin: the first-run setup is closed for good.
export class AdminSetupClosedError extends Error {
  constructor() {
    super('The instance already has an admin');
    this.name = 'AdminSetupClosedError';
  }
}

export class AdminSetupTokenInvalidError extends Error {
  constructor() {
    super('Invalid setup token');
    this.name = 'AdminSetupTokenInvalidError';
  }
}

export class AdminNotFoundError extends Error {
  constructor() {
    super('Admin not found');
    this.name = 'AdminNotFoundError';
  }
}

export class AdminEmailTakenError extends Error {
  constructor() {
    super('An admin already has this email address');
    this.name = 'AdminEmailTakenError';
  }
}

// The instance always keeps at least one owner: the last one is neither removed nor demoted.
export class AdminLastOwnerError extends Error {
  constructor() {
    super('The instance keeps at least one owner');
    this.name = 'AdminLastOwnerError';
  }
}

// Changing one's own password requires the current one.
export class AdminPasswordInvalidError extends Error {
  constructor() {
    super('The current password is not right');
    this.name = 'AdminPasswordInvalidError';
  }
}

export class ApplicationNotFoundError extends Error {
  constructor() {
    super('Application not found');
    this.name = 'ApplicationNotFoundError';
  }
}

export class ApplicationSlugTakenError extends Error {
  constructor() {
    super('An application already has this slug');
    this.name = 'ApplicationSlugTakenError';
  }
}

// The console's own words never name an application.
export class ApplicationSlugReservedError extends Error {
  constructor() {
    super('This slug is reserved');
    this.name = 'ApplicationSlugReservedError';
  }
}

// An application always keeps at least one owner: the last one is neither removed nor demoted.
export class ApplicationLastOwnerError extends Error {
  constructor() {
    super('An application keeps at least one owner');
    this.name = 'ApplicationLastOwnerError';
  }
}

// The person is the only owner of these applications: they are removed from none (#411). The
// rule is the one that keeps an application its last owner, for every application at once.
export class PrincipalSoleOwnerError extends ApplicationLastOwnerError {
  constructor(readonly applications: readonly SoleOwnerApplication[]) {
    super();
    this.name = 'PrincipalSoleOwnerError';
    this.message = 'The person is the only owner of an application';
  }
}

// Nobody the operator manages has this id, or they do not administer the application.
export class PrincipalNotFoundError extends Error {
  constructor() {
    super('Principal not found');
    this.name = 'PrincipalNotFoundError';
  }
}

// The instance's default application is the one a self-hosted instance serves: never deleted.
export class ApplicationDefaultError extends Error {
  constructor() {
    super('The default application cannot be deleted');
    this.name = 'ApplicationDefaultError';
  }
}

// Rows of the application that its deletion cannot reach are still referenced by the rows it
// deletes: nothing is deleted.
export class ApplicationDeletionBlockedError extends Error {
  constructor(
    readonly table: string,
    readonly constraint: string,
  ) {
    super('The application holds rows its deletion cannot reach: nothing was deleted');
    this.name = 'ApplicationDeletionBlockedError';
  }
}
