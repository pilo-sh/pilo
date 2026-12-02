import type { AccountDeletionBlocker, AccountReferences } from '@pilo/identity';
import type { ReleaseAccount } from '@pilo/organizations';

// Connects the identity domain to the organizations domain when the admin deletes an account
// (#216): what blocks it, and letting it go (its PERSONAL organization, its memberships).
export class OrganizationsAccountReferences implements AccountReferences {
  constructor(private readonly releaseAccount: ReleaseAccount) {}

  blockerOf(accountId: string): Promise<AccountDeletionBlocker | null> {
    return this.releaseAccount.blockerOf(accountId);
  }

  release(accountId: string): Promise<void> {
    return this.releaseAccount.release(accountId);
  }
}
