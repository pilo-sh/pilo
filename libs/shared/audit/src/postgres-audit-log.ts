import { sql } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import { generateId } from '@pilo-platform/ids';
import {
  AUDIT_EVENT_ID_PREFIX,
  AUDIT_LOCK_TIMEOUT_MS,
  AUDIT_RECORD_TIMEOUT_MS,
  AUDIT_STATEMENT_TIMEOUT_MS,
} from './audit.constants.js';
import { AuditRecordTimeoutError } from './audit.errors.js';
import { securityAuditEvents } from './audit.schema.js';
import type { AuditEvent, AuditLog } from './audit.types.js';

// Appends events to the security audit log, timed by the database clock. Bounded on both sides: the
// statement gives up on a lock or a slow run (so blocked writes do not pile up in the database), and
// the caller stops waiting after AUDIT_RECORD_TIMEOUT_MS (e.g. while waiting for a pooled
// connection).
export class PostgresAuditLog implements AuditLog {
  constructor(
    private readonly db: Database,
    private readonly timeoutMs = AUDIT_RECORD_TIMEOUT_MS,
  ) {}

  async record(event: AuditEvent): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new AuditRecordTimeoutError(this.timeoutMs)), this.timeoutMs);
    });
    try {
      await Promise.race([this.insert(event), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async insert(event: AuditEvent): Promise<void> {
    const { actor } = event;
    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('lock_timeout', ${`${AUDIT_LOCK_TIMEOUT_MS}ms`}, true), set_config('statement_timeout', ${`${AUDIT_STATEMENT_TIMEOUT_MS}ms`}, true)`,
      );
      await tx.insert(securityAuditEvents).values({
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
    });
  }
}
