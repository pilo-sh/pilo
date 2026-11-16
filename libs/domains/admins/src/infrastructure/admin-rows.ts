import { Admin } from '../domain/admin.js';
import { AdminSession } from '../domain/admin-session.js';
import type { AdminRow, AdminSessionRow } from './admins.types.js';

export function toAdmin(row: AdminRow): Admin {
  return Admin.restore(row);
}

export function toAdminRow(admin: Admin): AdminRow {
  return admin.toState();
}

export function toAdminSession(row: AdminSessionRow): AdminSession {
  return AdminSession.restore(row);
}
