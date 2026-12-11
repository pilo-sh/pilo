import type { AuditLogFilters } from './audit-log.types';

// The query the filters make: a day range becomes [start of `from`, start of the day after
// `to`) in the admin's time zone, as the API takes `to` exclusive.
export function auditQuery(filters: AuditLogFilters): Record<string, string | undefined> {
  return {
    actor: filters.actor || undefined,
    event: filters.event || undefined,
    from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : undefined,
    to: filters.to ? dayAfter(filters.to) : undefined,
  };
}

// Whether the range can be asked: the API refuses `from` not before `to`.
export function validRange(filters: AuditLogFilters): boolean {
  return !filters.from || !filters.to || filters.from <= filters.to;
}

// The start of the day after one, in the admin's time zone.
function dayAfter(day: string): string {
  const at = new Date(`${day}T00:00:00`);
  at.setDate(at.getDate() + 1);
  return at.toISOString();
}
