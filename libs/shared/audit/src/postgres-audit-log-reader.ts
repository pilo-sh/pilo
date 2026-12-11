import { and, eq, gte, lt, or, sql } from 'drizzle-orm';
import { type Database, Keyset } from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import { securityAuditEvents } from './audit.schema.js';
import type {
  AuditEventRow,
  AuditLogQuery,
  AuditLogReader,
  RecordedAuditActor,
  RecordedAuditEvent,
} from './audit.types.js';

// The actor as recorded, only the parts it holds; none for an event that names nobody.
function actorOf(row: AuditEventRow): RecordedAuditActor | null {
  if (row.credential === null) {
    return null;
  }
  const parts = {
    issuer: row.issuer,
    subject: row.subject,
    clientId: row.clientId,
    actor: row.actor,
    audience: row.audience,
    tokenId: row.tokenId,
  };
  return {
    credential: row.credential,
    ...Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== null)),
  };
}

function toRecorded(row: AuditEventRow): RecordedAuditEvent {
  return {
    id: row.id,
    occurredAt: row.occurredAt,
    event: row.event,
    action: row.action,
    resource: row.resource,
    result: row.result,
    status: row.status,
    requestId: row.requestId,
    actor: actorOf(row),
    requiredScope: row.requiredScope,
    details: row.details,
  };
}

// Reads one application's events of the security audit log (ADR-024 § 8), page by page in the
// query. The log is instance-level (no row level security): the application is said in the query,
// always, and an event recorded for no application is nobody's to read here.
export class PostgresAuditLogReader implements AuditLogReader {
  // Newest first; the id breaks ties between events of the same instant.
  private readonly order = new Keyset(
    [
      { column: securityAuditEvents.occurredAt, kind: 'instant' },
      { column: securityAuditEvents.id, kind: 'text' },
    ],
    'desc',
  );

  constructor(private readonly db: Database) {}

  async list(query: AuditLogQuery, page: PageRequest): Promise<Positioned<RecordedAuditEvent>[]> {
    const scope = and(
      eq(securityAuditEvents.requestApplicationId, query.applicationId),
      query.actor === undefined
        ? undefined
        : or(
            eq(securityAuditEvents.subject, query.actor),
            eq(securityAuditEvents.tokenId, query.actor),
          ),
      query.event === undefined ? undefined : eq(securityAuditEvents.event, query.event),
      query.action === undefined ? undefined : eq(securityAuditEvents.action, query.action),
      query.from === undefined ? undefined : gte(securityAuditEvents.occurredAt, query.from),
      query.to === undefined ? undefined : lt(securityAuditEvents.occurredAt, query.to),
    );
    const rows = await this.order.read(page, {
      locate: async (id) => {
        const [found] = await this.db
          .select({ position: this.order.position })
          .from(securityAuditEvents)
          .where(and(scope, eq(securityAuditEvents.id, id)));
        return found?.position;
      },
      rows: ({ after, limit, offset }) =>
        this.db
          .select({ row: securityAuditEvents, position: this.order.position })
          .from(securityAuditEvents)
          .where(and(scope, after ?? sql`true`))
          .orderBy(...this.order.orderBy)
          .limit(limit)
          .offset(offset),
    });
    return rows.map(({ item, key }) => ({ item: toRecorded(item.row), key }));
  }
}
