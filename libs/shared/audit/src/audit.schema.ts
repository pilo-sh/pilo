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
    // The application the operation acted for (ADR-024 § 8): its admins read its events, and no
    // other's. None for what is about the instance as a whole (sign-ins, the first run, the
    // operator API) and for events recorded before it was kept. Not named `application_id` on
    // purpose: the log is instance-level and append only, it outlives an application's deletion
    // (#384), and row level security never hides it from the instance.
    requestApplicationId: text('request_application_id'),
  },
  (table) => [
    index('security_audit_events_occurred_at_idx').on(table.occurredAt),
    // An application's events, newest first, page by page.
    index('security_audit_events_application_idx').on(
      table.requestApplicationId,
      table.occurredAt,
      table.id,
    ),
  ],
);
