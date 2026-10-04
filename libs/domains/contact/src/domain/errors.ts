export class ContactMessageInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContactMessageInvalidError';
  }
}

export class ContactTopicNotAllowedError extends Error {
  constructor(readonly topic: string) {
    super(`Topic "${topic}" is not in the instance's topic whitelist`);
    this.name = 'ContactTopicNotAllowedError';
  }
}

export class ContactTopicAlreadyExistsError extends Error {
  constructor(readonly topic: string) {
    super(`Topic "${topic}" already exists`);
    this.name = 'ContactTopicAlreadyExistsError';
  }
}

export class ContactTopicNotFoundError extends Error {
  constructor(readonly topic: string) {
    super(`Topic "${topic}" not found`);
    this.name = 'ContactTopicNotFoundError';
  }
}
