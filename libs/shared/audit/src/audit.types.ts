import type { PageRequest, Positioned } from '@pilo/pagination';
import type { securityAuditEvents } from './audit.schema.js';
import type { AUDIT_CREDENTIALS, AUDIT_EVENTS, AUDIT_RESULTS } from './audit.constants.js';

export type AuditEventName = (typeof AUDIT_EVENTS)[keyof typeof AUDIT_EVENTS];
export type AuditCredential = (typeof AUDIT_CREDENTIALS)[number];
export type AuditResult = (typeof AUDIT_RESULTS)[number];

// Who acted, as the credential says (ADR-013 § 10). For an admin API key (ADR-024 § 8), the subject
// is the admin who created it, the actor its visible prefix and the token id its id. The subject is recorded as given by the issuer,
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
  // The application the operation acted for; none (absent or null) for what is about the instance
  // as a whole.
  applicationId?: string | null;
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

// What an application's admins read of its security audit log (ADR-024 § 8): its events only.
export interface AuditLogQuery {
  applicationId: string;
  // An admin's id or an admin key's id: the events whose subject or token id it is.
  actor?: string | undefined;
  event?: string | undefined;
  action?: string | undefined;
  // From (included) and until (excluded).
  from?: Date | undefined;
  to?: Date | undefined;
}

// One event as recorded. Its credential is a string: events written by the database itself
// (`cloud`, migration 0071) name one outside AUDIT_CREDENTIALS.
export interface RecordedAuditEvent {
  id: string;
  occurredAt: Date;
  event: string;
  action: string;
  resource: string | null;
  result: string;
  status: number;
  requestId: string | null;
  actor: RecordedAuditActor | null;
  requiredScope: string | null;
  details: AuditDetails;
}

export interface RecordedAuditActor extends Omit<AuditActor, 'credential'> {
  credential: string;
}

export interface AuditLogReader {
  // Newest first, up to `limit + 1` after the page's place.
  list(query: AuditLogQuery, page: PageRequest): Promise<Positioned<RecordedAuditEvent>[]>;
}

export type AuditEventRow = typeof securityAuditEvents.$inferSelect;
