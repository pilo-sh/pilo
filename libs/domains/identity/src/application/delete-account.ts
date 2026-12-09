import { AccountDeletionBlockedError, AccountNotFoundError } from '../domain/errors.js';
import type { AccountReferences, AccountRepository } from './identity.types.js';

// Deletes an account: the admin's (#216), or the person's own (#404), who is then the actor of
// what the other domains report. Refused while it owns a TEAM organization or one of its
// organizations has a running paid subscription, with the organizations that block: nothing is
// cascaded. The other domains let it go first (its PERSONAL organization is deleted, it leaves the
// others), then the account, its sessions and sign-in methods are deleted: its address can sign up
// again.
export class DeleteAccount {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly references: AccountReferences,
  ) {}

  async execute(accountId: string, actorAccountId?: string): Promise<void> {
    if (!(await this.accounts.findById(accountId))) {
      throw new AccountNotFoundError();
    }
    const block = await this.references.blockOf(accountId);
    if (block) {
      throw new AccountDeletionBlockedError(block.blocker, block.organizations);
    }
    await this.references.release(accountId, actorAccountId);
    await this.accounts.delete(accountId);
  }
}
