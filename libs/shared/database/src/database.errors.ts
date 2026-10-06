// The configured instance identifier differs from the recorded one, or one of them is missing:
// the process fails closed before serving anything (ADR-013 § 3).
export class InstanceIdentityMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InstanceIdentityMismatchError';
  }
}
