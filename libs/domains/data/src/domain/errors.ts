// A definition that breaks a rule of ADR-014 §§ 1–2.
export class DataInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataInvalidError';
  }
}

// A change that is not additive (ADR-014 § 3): it needs a new collection.
export class CollectionChangeRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CollectionChangeRefusedError';
  }
}

export class CollectionNotFoundError extends Error {
  constructor() {
    super('Collection not found');
    this.name = 'CollectionNotFoundError';
  }
}

export class CollectionLimitReachedError extends Error {
  constructor(limit: number) {
    super(`An instance holds at most ${limit} collections`);
    this.name = 'CollectionLimitReachedError';
  }
}

// Another definition of the same collection was saved meanwhile.
export class CollectionConcurrentChangeError extends Error {
  constructor() {
    super('The collection changed meanwhile: read it and retry');
    this.name = 'CollectionConcurrentChangeError';
  }
}
