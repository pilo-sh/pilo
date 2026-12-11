import type { AuthenticatedAdmin } from '@pilo/admins';
import type { AuditActor } from '@pilo/audit';
import type { AdminPrincipal, PresentedAdminKeyIdentity } from './api.types.js';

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

// An admin API key (ADR-024 § 8): the admin who created it as the subject, its visible prefix as
// the acting party, its id as the token id. Never its secret nor its hash.
export function adminKeyActorOf(key: PresentedAdminKeyIdentity): AuditActor {
  return { credential: 'admin_key', subject: key.createdBy, actor: key.prefix, tokenId: key.id };
}
