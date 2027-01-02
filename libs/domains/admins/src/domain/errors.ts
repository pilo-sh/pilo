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

// The instance's default application is the one a self-hosted instance serves: never deleted,
// and never put in a group.
export class ApplicationDefaultError extends Error {
  constructor(message = 'The default application cannot be deleted') {
    super(message);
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

// No group of applications has this id for the operator.
export class ApplicationGroupNotFoundError extends Error {
  constructor() {
    super('Group not found');
    this.name = 'ApplicationGroupNotFoundError';
  }
}

// A group is deleted once it holds no application: deleting one never deletes an application.
export class ApplicationGroupNotEmptyError extends Error {
  constructor() {
    super('The group still holds applications');
    this.name = 'ApplicationGroupNotEmptyError';
  }
}

// A group that holds an application keeps at least one owner: the last one is neither removed
// nor demoted. It is "an application keeps an owner", for the applications of a group.
export class ApplicationGroupSoleOwnerError extends Error {
  constructor() {
    super('A group that holds applications keeps at least one owner');
    this.name = 'ApplicationGroupSoleOwnerError';
  }
}

// An application enters a group that has an owner only: it would have none otherwise.
export class ApplicationGroupWithoutOwnerError extends Error {
  constructor() {
    super('The group has no owner: give it one before it holds an application');
    this.name = 'ApplicationGroupWithoutOwnerError';
  }
}

// A grouped application takes its roles from its group alone: nobody is given, changed or
// removed a role in the application itself.
export class ApplicationGroupedError extends Error {
  constructor() {
    super('The application belongs to a group: its roles are those of the group');
    this.name = 'ApplicationGroupedError';
  }
}

export class AdminKeyInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminKeyInvalidError';
  }
}

export class AdminKeyNotFoundError extends Error {
  constructor(readonly adminKeyId: string) {
    super('Admin key not found');
    this.name = 'AdminKeyNotFoundError';
  }
}

// The creator's role in the application does not hold every scope asked for the key (ADR-024 § 3).
export class AdminKeyScopeNotGrantableError extends Error {
  constructor(readonly scopes: readonly string[]) {
    super(`Your role cannot give these scopes to an admin key: ${scopes.join(', ')}`);
    this.name = 'AdminKeyScopeNotGrantableError';
  }
}

// The operator already made a key for this authorization in the application (ADR-030 § 3): the
// exchange of an authorization code makes one key at most.
export class AdminKeyGrantTakenError extends Error {
  constructor(readonly grantId: string) {
    super('A key was already made for this grantId in the application');
    this.name = 'AdminKeyGrantTakenError';
  }
}
