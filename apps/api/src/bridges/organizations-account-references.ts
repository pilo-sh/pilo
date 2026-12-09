import type { AccountDeletionBlock, AccountReferences } from '@pilo/identity';
import type { ReleaseAccount } from '@pilo/organizations';

// Connects the identity domain to the organizations domain when an account is deleted, by the
// admin (#216) or by the person themselves (#404): what blocks it, and letting it go (its PERSONAL
// organization, its memberships).
export class OrganizationsAccountReferences implements AccountReferences {
  constructor(private readonly releaseAccount: ReleaseAccount) {}

  blockOf(accountId: string): Promise<AccountDeletionBlock | null> {
    return this.releaseAccount.blockOf(accountId);
  }

  release(accountId: string, actorAccountId?: string): Promise<void> {
    return this.releaseAccount.release(accountId, actorAccountId);
  }
}
