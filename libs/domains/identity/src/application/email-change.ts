import type { Account } from '../domain/account.js';
import { EmailAlreadyUsedError } from '../domain/errors.js';
import type { AccountRepository, Authenticator, Clock } from './identity.types.js';

// The pending change is over without changing anything: its code no longer works.
export async function abandonEmailChange(
  authenticator: Authenticator,
  accounts: AccountRepository,
  account: Account,
  clock: Clock,
): Promise<void> {
  const pending = account.pendingEmail;
  if (pending !== null) {
    await authenticator.cancelEmailChange(account.email, pending);
    account.cancelEmailChange(clock());
    await accounts.savePendingEmail(account);
  }
}

// An address is free for an email change as it is for a sign-up: no verified account holds it,
// and an abandoned sign-up (never verified) is replaced. When another account took it, the
// pending change can no longer succeed: it is abandoned and refused.
export async function claimPendingAddress(
  authenticator: Authenticator,
  accounts: AccountRepository,
  account: Account,
  email: string,
  clock: Clock,
): Promise<void> {
  const holder = await accounts.findByEmail(email);
  if (holder?.emailVerified) {
    await abandonEmailChange(authenticator, accounts, account, clock);
    throw new EmailAlreadyUsedError();
  }
  if (holder) {
    await accounts.deleteUnverified(holder.id);
  }
}
