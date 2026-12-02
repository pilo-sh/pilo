import { AccountDeletionBlockedError, AccountNotFoundError } from '../domain/errors.js';
import type { AccountReferences, AccountRepository } from './identity.types.js';

// The admin deletes an account (#216). Refused while it owns a TEAM organization or one of its
// organizations has a running paid subscription. The other domains let it go first (its PERSONAL
// organization is deleted, it leaves the others), then the account, its sessions and sign-in
// methods are deleted: its address can sign up again.
export class DeleteAccount {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly references: AccountReferences,
  ) {}

  async execute(accountId: string): Promise<void> {
    if (!(await this.accounts.findById(accountId))) {
      throw new AccountNotFoundError();
    }
    const blocker = await this.references.blockerOf(accountId);
    if (blocker) {
      throw new AccountDeletionBlockedError(blocker);
    }
    await this.references.release(accountId);
    await this.accounts.delete(accountId);
  }
}
