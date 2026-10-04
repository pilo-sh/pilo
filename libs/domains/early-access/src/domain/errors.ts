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
