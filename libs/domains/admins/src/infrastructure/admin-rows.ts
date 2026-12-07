import { Admin } from '../domain/admin.js';
import { AdminSession } from '../domain/admin-session.js';
import type { AdminRow, AdminSessionRow, MembershipRow } from './admins.types.js';

export function toAdmin(row: AdminRow): Admin {
  return Admin.restore(row);
}

export function toAdminRow(admin: Admin): AdminRow {
  return admin.toState();
}

export function toAdminSession(row: AdminSessionRow): AdminSession {
  return AdminSession.restore(row);
}

// An admin's membership of the current application, with the admin's role (#326). Its application
// is the request's (the column's default): roles are written where the admin is managed.
export function toMembershipRow(admin: Admin): MembershipRow {
  const { id, role, createdAt } = admin.toState();
  return { adminId: id, role, createdAt };
}
