// Who acted (libs/shared/audit, AuditActor): for a console session, the subject is the admin's id;
// for an admin API key, the subject is the admin who created it and the token id the key's id.
export interface AuditActor {
  credential: string;
  issuer?: string;
  subject?: string;
  clientId?: string;
  actor?: string;
  audience?: string;
  tokenId?: string;
}

// One event of the application's security audit log (GET /v1/admin/audit-log, ADR-024 § 8).
export interface AuditEvent {
  id: string;
  occurredAt: string;
  event: string;
  action: string;
  resource: string | null;
  result: 'success' | 'failure';
  status: number;
  requestId: string | null;
  // The scope that authorized it, or the one that lacked when refused.
  requiredScope: string | null;
  actor: AuditActor | null;
  details: Record<string, unknown>;
}

export interface AuditLogPage {
  items: AuditEvent[];
  pageInfo: { nextCursor: string | null };
}

// The filters as chosen: an admin or admin key id, one event, a range of days (both included).
export interface AuditLogFilters {
  actor: string;
  event: string;
  from: string;
  to: string;
}
