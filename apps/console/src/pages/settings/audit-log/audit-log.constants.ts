import type { AuditLogFilters } from './audit-log.types';

// apps/api, audit-log.controller.ts (ADR-024 § 8).
export const AUDIT_LOG_API = '/v1/admin/audit-log';
export const AUDIT_LOG_KEY = ['audit-log'] as const;
export const AUDIT_LOG_PAGE_SIZE = 50;

// The events an application's log holds (libs/shared/audit, AUDIT_EVENTS, and the admin keys').
export const AUDIT_LOG_EVENTS: readonly string[] = [
  'admin.operation',
  'admin.access_denied',
  'api_key.created',
  'api_key.updated',
  'api_key.revoked',
  'admin_key.created',
  'admin_key.revoked',
];

// Managing admins (admins-admin.controller.ts): routes a self-hosted instance only has (ADR-022
// § 8), so an operated instance's log never holds these.
export const AUDIT_LOG_ADMIN_EVENTS: readonly string[] = [
  'admin.created',
  'admin.role_changed',
  'admin.removed',
];

export const NO_AUDIT_FILTERS: AuditLogFilters = { actor: '', event: '', from: '', to: '' };
