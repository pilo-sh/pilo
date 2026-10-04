// Machine-readable context of an error, e.g. { remainingAttempts: 2 }, { retryAfter: 60 },
// { fields: [{ path: 'email', message: '…' }] }. Optional and additive.
export type ErrorDetails = Record<string, unknown>;

export interface ErrorEnvelope {
  code: string;
  message: string;
  requestId: string;
  details?: ErrorDetails;
}

export interface HttpErrorOptions {
  headers?: Record<string, string>;
  details?: ErrorDetails;
}

export interface InvalidField {
  path: string;
  message: string;
}

export type SchemaDirection = 'input' | 'output';

// admin: instance admin secret (Pilo) · runtime: API key · public: no credential.
export type RouteAudience = 'admin' | 'runtime' | 'public';
