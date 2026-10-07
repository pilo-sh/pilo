export class AuditRecordTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`The audit event was not recorded within ${timeoutMs} ms`);
    this.name = 'AuditRecordTimeoutError';
  }
}

// More audit writes are in flight than admitted: the event is dropped (best-effort audit).
export class AuditOverloadedError extends Error {
  constructor(maxInFlight: number) {
    super(`${maxInFlight} audit writes already in flight: event dropped`);
    this.name = 'AuditOverloadedError';
  }
}
