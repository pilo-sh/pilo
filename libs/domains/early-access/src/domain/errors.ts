export class EarlyAccessRequestInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EarlyAccessRequestInvalidError';
  }
}

export class EarlyAccessRequestNotFoundError extends Error {
  constructor(readonly requestId: string) {
    super('Early access request not found');
    this.name = 'EarlyAccessRequestNotFoundError';
  }
}

export class EarlyAccessProfileNotAllowedError extends Error {
  constructor(readonly profile: string) {
    super(`Profile "${profile}" is not in the instance's profile whitelist`);
    this.name = 'EarlyAccessProfileNotAllowedError';
  }
}

export class EarlyAccessProfileAlreadyExistsError extends Error {
  constructor(readonly profile: string) {
    super(`Profile "${profile}" already exists`);
    this.name = 'EarlyAccessProfileAlreadyExistsError';
  }
}

export class EarlyAccessProfileNotFoundError extends Error {
  constructor(readonly profile: string) {
    super(`Profile "${profile}" not found`);
    this.name = 'EarlyAccessProfileNotFoundError';
  }
}

export class EarlyAccessSignUpUrlMissingError extends Error {
  constructor() {
    super('The early access settings have no sign-up URL to invite with');
    this.name = 'EarlyAccessSignUpUrlMissingError';
  }
}

// An invited address already has access: declining it would change nothing (#522).
export class EarlyAccessRequestAlreadyInvitedError extends Error {
  constructor() {
    super('This request is already invited');
    this.name = 'EarlyAccessRequestAlreadyInvitedError';
  }
}
