import type { ProviderLinkOwner } from '../application/identity.types.js';
import { LINK_SESSION_STATE_FIELD } from './identity.constants.js';

// Who started the link a stored OAuth state is for (#424), or null for a sign-in's state. A link
// without its session matches no session.
export function linkOwnerOf(state: unknown): ProviderLinkOwner | null {
  const data = state as ({ link?: { userId?: unknown } | null } & Record<string, unknown>) | null;
  const accountId = data?.link?.userId;
  if (accountId === undefined || accountId === null) {
    return null;
  }
  const sessionId = data?.[LINK_SESSION_STATE_FIELD];
  return {
    accountId: String(accountId),
    sessionId: typeof sessionId === 'string' ? sessionId : '',
  };
}

export function sameLinkOwner(a: ProviderLinkOwner | null, b: ProviderLinkOwner | null): boolean {
  return a?.accountId === b?.accountId && a?.sessionId === b?.sessionId;
}
