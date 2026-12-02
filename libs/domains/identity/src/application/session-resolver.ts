import { SessionInvalidError } from '../domain/errors.js';
import type { AccountRepository, Authenticator, CurrentSession } from './identity.types.js';

// Resolves the person behind a session token, or fails with SessionInvalidError.
export async function resolveSession(
  authenticator: Authenticator,
  accounts: AccountRepository,
  token: string,
): Promise<CurrentSession> {
  const session = await authenticator.findSession(token);
  const account = session ? await accounts.findById(session.accountId) : null;
  // A suspended account's sessions are ended; one created meanwhile is refused as well.
  if (!session || !account || account.isSuspended) {
    throw new SessionInvalidError();
  }
  return { session, account };
}
