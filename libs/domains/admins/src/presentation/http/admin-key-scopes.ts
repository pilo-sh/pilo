import { ADMIN_KEY_SCOPES } from '@pilo/http';
import type { AdminRole } from '../../domain/admins.types.js';
import { ADMIN_ROLE_SCOPES } from './admins.constants.js';

// What an admin key may hold, or use, under a credential holding these admin scopes (ADR-024 § 3):
// those of them that admin keys may hold at all, in catalog order. One rule for creating a key and
// for each request it makes, read from the roles' own scopes, not from another table.
export function adminKeyScopesOf(heldScopes: readonly string[]): string[] {
  return ADMIN_KEY_SCOPES.filter((scope) => heldScopes.includes(scope));
}

// The same for a role in the application.
export function adminKeyScopesFor(role: AdminRole): string[] {
  return adminKeyScopesOf(ADMIN_ROLE_SCOPES[role]);
}
