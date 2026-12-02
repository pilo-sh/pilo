import { AccountSuspendedError } from '../domain/errors.js';
import type { Authenticator, SignedIn } from './identity.types.js';

// A suspended account never keeps a session: the one its sign-in just created is ended (#216).
export async function refuseSuspended(
  authenticator: Authenticator,
  signedIn: SignedIn,
): Promise<SignedIn> {
  if (signedIn.account.isSuspended) {
    await authenticator.signOut(signedIn.session.token);
    throw new AccountSuspendedError();
  }
  return signedIn;
}
