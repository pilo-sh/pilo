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

export class ApplicationEmailInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApplicationEmailInvalidError';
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

// The SMTP server is one the instance may not connect to (docs/SECURITY.md → Outbound
// connections). The message names the rule, never an address the host resolved to.
export class EmailDestinationRefusedError extends Error {
  constructor(readonly field: 'smtpHost' | 'smtpPort') {
    super(
      field === 'smtpHost'
        ? 'The SMTP server is refused: a private, loopback, link-local or reserved address'
        : 'The SMTP port is refused: use 25, 465, 587 or 2525',
    );
    this.name = 'EmailDestinationRefusedError';
  }
}
