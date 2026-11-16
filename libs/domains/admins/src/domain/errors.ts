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
