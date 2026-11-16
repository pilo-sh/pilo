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
