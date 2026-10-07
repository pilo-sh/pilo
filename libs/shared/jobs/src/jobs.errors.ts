// What a failed job stores (#70): a safe description of its error, with no cause attached, so that
// pg-boss never serializes the original error (its message, properties and causes).
export class JobFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JobFailedError';
  }
}
