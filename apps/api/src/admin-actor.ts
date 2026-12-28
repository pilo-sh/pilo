import type { AuthenticatedAdmin } from '@pilo/admins';
import type { AuditActor } from '@pilo/audit';
import type { PresentedAdminKeyIdentity } from './api.types.js';

// The admin secret, for the security audit log: no subject to attribute it to.
export function adminSecretActor(): AuditActor {
  return { credential: 'admin_secret' };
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
