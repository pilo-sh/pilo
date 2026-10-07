import { index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { AuditDetails } from './audit.types.js';

// The security audit log (ADR-013 § 10): append only, instance-level (not tenant-owned). The
// migration that creates it refuses updates and deletions.
export const securityAuditEvents = pgTable(
  'security_audit_events',
  {
    id: text('id').primaryKey(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    event: text('event').notNull(),
    action: text('action').notNull(),
    resource: text('resource'),
    result: text('result').notNull(),
    status: integer('status').notNull(),
    requestId: text('request_id'),
    credential: text('credential'),
    issuer: text('issuer'),
    subject: text('subject'),
    clientId: text('client_id'),
    actor: text('actor'),
    audience: text('audience'),
    tokenId: text('token_id'),
    requiredScope: text('required_scope'),
    details: jsonb('details').$type<AuditDetails>().notNull(),
  },
  (table) => [index('security_audit_events_occurred_at_idx').on(table.occurredAt)],
);
