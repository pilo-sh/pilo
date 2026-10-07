export class AuditRecordTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`The audit event was not recorded within ${timeoutMs} ms`);
    this.name = 'AuditRecordTimeoutError';
  }
}
