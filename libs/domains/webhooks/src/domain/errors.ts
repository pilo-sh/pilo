// `field` names the invalid input, so that a client can attach the message to it.
export class WebhooksInvalidError extends Error {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
    this.name = 'WebhooksInvalidError';
  }
}

// The endpoint's address could make Platform call its own network (ADR-018 § 4).
export class WebhookUrlRefusedError extends Error {
  readonly field = 'url';

  constructor(reason: string) {
    super(`The endpoint URL is refused: ${reason}`);
    this.name = 'WebhookUrlRefusedError';
  }
}

export class WebhookEndpointNotFoundError extends Error {
  constructor() {
    super('Webhook endpoint not found');
    this.name = 'WebhookEndpointNotFoundError';
  }
}

export class WebhookEndpointsLimitError extends Error {
  constructor(limit: number) {
    super(`An instance has at most ${limit} webhook endpoints`);
    this.name = 'WebhookEndpointsLimitError';
  }
}
