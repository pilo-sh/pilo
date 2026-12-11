import { sql } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import { generateId } from '@pilo/ids';
import {
  AUDIT_EVENT_ID_PREFIX,
  AUDIT_LOCK_TIMEOUT_MS,
  AUDIT_MAX_IN_FLIGHT,
  AUDIT_RECORD_TIMEOUT_MS,
  AUDIT_STATEMENT_TIMEOUT_MS,
} from './audit.constants.js';
import { AuditOverloadedError, AuditRecordTimeoutError } from './audit.errors.js';
import { securityAuditEvents } from './audit.schema.js';
import type { AuditEvent, AuditLog, AuditLogLimits } from './audit.types.js';

// Appends events to the security audit log, timed by the database clock. Bounded everywhere, so that
// a failing audit never weighs on the rest of Pilo (ADR-013 § 10, best-effort):
// - admission: at most `maxInFlight` writes, started or waiting, at once; beyond, dropped at once;
// - connection: the audit's own pool bounds the wait for a connection (AuditModule);
// - expiry: once the caller stopped waiting, a write that finally gets a connection writes nothing;
// - database: lock and statement timeouts end a blocked or slow insert.
export class PostgresAuditLog implements AuditLog {
  private inFlight = 0;
  private readonly timeoutMs: number;
  private readonly maxInFlight: number;

  constructor(
    private readonly db: Database,
    limits: Partial<AuditLogLimits> = {},
  ) {
    this.timeoutMs = limits.timeoutMs ?? AUDIT_RECORD_TIMEOUT_MS;
    this.maxInFlight = limits.maxInFlight ?? AUDIT_MAX_IN_FLIGHT;
  }

  // Writes started or waiting for a connection: what the admission bounds.
  get pending(): number {
    return this.inFlight;
  }

  async record(event: AuditEvent): Promise<void> {
    if (this.inFlight >= this.maxInFlight) {
      throw new AuditOverloadedError(this.maxInFlight);
    }
    this.inFlight += 1;
    const work = { expired: false };
    const write = this.insert(event, work).finally(() => {
      this.inFlight -= 1;
    });
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        work.expired = true;
        reject(new AuditRecordTimeoutError(this.timeoutMs));
      }, this.timeoutMs);
    });
    // The abandoned write still settles (its connection wait times out, or it finds itself expired).
    write.catch(() => undefined);
    try {
      await Promise.race([write, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async insert(event: AuditEvent, work: { expired: boolean }): Promise<void> {
    const { actor } = event;
    await this.db.transaction(async (tx) => {
      // Got a connection after the caller gave up: write nothing (the transaction rolls back).
      if (work.expired) {
        throw new AuditRecordTimeoutError(this.timeoutMs);
      }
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
        requestApplicationId: event.applicationId ?? null,
      });
    });
  }
}
