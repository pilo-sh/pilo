import type { Database } from '@pilo-platform/database';
import { generateId } from '@pilo-platform/ids';
import { AUDIT_EVENT_ID_PREFIX } from './audit.constants.js';
import { securityAuditEvents } from './audit.schema.js';
import type { AuditEvent, AuditLog } from './audit.types.js';

// Appends events to the security audit log, timed by the database clock.
export class PostgresAuditLog implements AuditLog {
  constructor(private readonly db: Database) {}

  async record(event: AuditEvent): Promise<void> {
    const { actor } = event;
    await this.db.insert(securityAuditEvents).values({
      id: generateId(AUDIT_EVENT_ID_PREFIX),
      event: event.event,
      action: event.action,
      resource: event.resource,
      result: event.result,
      status: event.status,
      requestId: event.requestId,
      credential: actor?.credential ?? null,
      issuer: actor?.issuer ?? null,
      subject: actor?.subject ?? null,
      clientId: actor?.clientId ?? null,
      actor: actor?.actor ?? null,
      audience: actor?.audience ?? null,
      tokenId: actor?.tokenId ?? null,
      requiredScope: event.requiredScope,
      details: event.details,
    });
  }
}
