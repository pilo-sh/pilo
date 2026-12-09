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
