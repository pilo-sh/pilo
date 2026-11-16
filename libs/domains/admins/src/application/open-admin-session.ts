import { generateId } from '@pilo-platform/ids';
import type { Admin } from '../domain/admin.js';
import { AdminSession } from '../domain/admin-session.js';
import { ADMIN_SESSION_ID_PREFIX } from '../domain/admins.constants.js';
import type { AdminSessionRepository, OpenedAdminSession, SecretTokens } from './admins.types.js';

// A new console session for an admin who just proved who they are.
export async function openAdminSession(
  sessions: AdminSessionRepository,
  tokens: SecretTokens,
  admin: Admin,
  now: Date,
): Promise<OpenedAdminSession> {
  const token = tokens.generate();
  const session = AdminSession.open({
    id: generateId(ADMIN_SESSION_ID_PREFIX),
    adminId: admin.id,
    tokenHash: tokens.digest(token),
    now,
  });
  await sessions.create(session);
  return { admin, session, token, csrfToken: tokens.csrfOf(token) };
}
