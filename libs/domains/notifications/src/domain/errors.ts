export class EmailSettingsInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailSettingsInvalidError';
  }
}

export class EmailTemplateInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailTemplateInvalidError';
  }
}

export class EmailTemplateNotFoundError extends Error {
  constructor(
    readonly type: string,
    readonly locale: string,
  ) {
    super(`No template for "${type}" in "${locale}"`);
    this.name = 'EmailTemplateNotFoundError';
  }
}

export class UnknownEmailTypeError extends Error {
  constructor(readonly type: string) {
    super(`Unknown email type "${type}"`);
    this.name = 'UnknownEmailTypeError';
  }
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email settings are not configured for this instance');
    this.name = 'EmailNotConfiguredError';
  }
}

export class EmailDeliveryFailedError extends Error {
  // `reason` is a provider-neutral code (e.g. EAUTH, ECONNECTION): never credentials.
  constructor(readonly reason: string) {
    super(`Email delivery failed (${reason})`);
    this.name = 'EmailDeliveryFailedError';
  }
}
