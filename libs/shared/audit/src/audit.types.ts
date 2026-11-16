import type { AUDIT_CREDENTIALS, AUDIT_EVENTS, AUDIT_RESULTS } from './audit.constants.js';

export type AuditEventName = (typeof AUDIT_EVENTS)[keyof typeof AUDIT_EVENTS];
export type AuditCredential = (typeof AUDIT_CREDENTIALS)[number];
export type AuditResult = (typeof AUDIT_RESULTS)[number];

// Who acted, as the credential says (ADR-013 § 10). The subject is recorded as given by the issuer,
// never linked to the instance's own users; for a console session, it is the admin account's id and
// the token id the session's id (ADR-015 § 4). Never a token, secret or credential value.
export interface AuditActor {
  credential: AuditCredential;
  issuer?: string;
  subject?: string;
  clientId?: string;
  // The acting service of a delegation (act.sub).
  actor?: string;
  audience?: string;
  tokenId?: string;
}

// Structured context of an event, chosen by the code that records it (e.g. the scopes of a new
// key). Never request bodies, tokens or secrets.
export type AuditDetails = Record<string, string | number | boolean | null | string[]>;

export interface AuditEvent {
  event: AuditEventName;
  // e.g. `POST /v1/admin/api-keys`: the route, not the URL.
  action: string;
  // The concrete resource, e.g. `/v1/admin/api-keys/key_01…`.
  resource: string | null;
  result: AuditResult;
  status: number;
  requestId: string | null;
  actor: AuditActor | null;
  // The scope that authorized the operation, when the route requires one.
  requiredScope: string | null;
  details: AuditDetails;
}

export interface AuditLog {
  record(event: AuditEvent): Promise<void>;
}

export interface AuditLogLimits {
  // How long a caller waits for a write.
  timeoutMs: number;
  // How many writes may be started or waiting at once.
  maxInFlight: number;
}
