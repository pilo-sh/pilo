import type { GetAccounts } from '@pilo-platform/identity';
import type { AccountDirectory, AccountProfile } from '@pilo-platform/organizations';

// Connects the organizations domain to the identity domain: profiles of members.
export class IdentityAccountDirectory implements AccountDirectory {
  constructor(private readonly getAccounts: GetAccounts) {}

  async profiles(accountIds: string[]): Promise<AccountProfile[]> {
    const accounts = await this.getAccounts.execute({ accountIds });
    return accounts.map((account) => {
      const { id, email, firstName, avatarUrl } = account.toState();
      return { accountId: id, email, firstName, avatarUrl };
    });
  }
}
