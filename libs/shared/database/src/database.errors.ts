// The configured instance identifier differs from the recorded one, or one of them is missing:
// the process fails closed before serving anything (ADR-013 § 3).
export class InstanceIdentityMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InstanceIdentityMismatchError';
  }
}

// The worker's configuration and the mode the API recorded for the instance disagree, or the API
// has not recorded it: the worker fails closed before consuming anything (ADR-022 § 8, #401).
export class InstanceModeMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InstanceModeMismatchError';
  }
}

// A table's row level security policies are of a shape the purge of an application cannot empty
// the table under: nothing is deleted (application-purge.ts, #384).
export class ApplicationPurgeUnsupportedError extends Error {
  constructor(
    readonly table: string,
    reason: string,
  ) {
    super(`Table "${table}" cannot be emptied for an application: ${reason}`);
    this.name = 'ApplicationPurgeUnsupportedError';
  }
}

// Rows the purge of an application could not see under row level security still reference the
// rows it deletes: the transaction fails, and nothing is deleted (application-purge.ts, #384).
export class ApplicationPurgeBlockedError extends Error {
  constructor(
    readonly table: string,
    readonly constraint: string,
  ) {
    super(`Rows of "${table}" are still referenced (${constraint})`);
    this.name = 'ApplicationPurgeBlockedError';
  }
}
