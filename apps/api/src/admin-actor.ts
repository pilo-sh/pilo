import type { AuthenticatedAdmin } from '@pilo-platform/admins';
import type { AuditActor } from '@pilo-platform/audit';
import type { AdminPrincipal } from './api.types.js';

// Who acted on the admin API, for the security audit log: the admin token's principal, or the
// transitional admin secret (no subject to attribute it to).
export function adminActorOf(principal: AdminPrincipal | undefined): AuditActor {
  if (!principal) {
    return { credential: 'admin_secret' };
  }
  return {
    credential: 'admin_token',
    issuer: principal.issuer,
    subject: principal.subject,
    clientId: principal.clientId,
    ...(principal.actor ? { actor: principal.actor } : {}),
    audience: principal.audience,
    tokenId: principal.tokenId,
  };
}

// An admin signed in to the console (ADR-015 § 4): the account, and the session it acted with.
export function adminSessionActorOf(admin: AuthenticatedAdmin): AuditActor {
  return { credential: 'admin_session', subject: admin.id, tokenId: admin.sessionId };
}
