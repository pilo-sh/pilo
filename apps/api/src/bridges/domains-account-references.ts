import type { AccountDeletionBlock, AccountReferences } from '@pilo/identity';
import type { ReleaseAccount } from '@pilo/organizations';
import type { ReleaseAccountPins } from '@pilo/projects';

// Connects the identity domain to the domains holding something of an account when it is
// deleted, by the admin (#216) or by the person themselves (#404). Organizations say what blocks
// it, then let it go (its PERSONAL organization, its memberships); projects remove its pins
// (#408). Each domain removes its own rows: identity names none of them.
export class DomainsAccountReferences implements AccountReferences {
  constructor(
    private readonly releaseAccount: ReleaseAccount,
    private readonly releaseAccountPins: ReleaseAccountPins,
  ) {}

  blockOf(accountId: string): Promise<AccountDeletionBlock | null> {
    return this.releaseAccount.blockOf(accountId);
  }

  // Organizations first, as the only step that reports anything; both are idempotent, so a
  // deletion retried after either failed starts again from the first.
  async release(accountId: string, actorAccountId?: string): Promise<void> {
    await this.releaseAccount.release(accountId, actorAccountId);
    await this.releaseAccountPins.execute(accountId);
  }
}
