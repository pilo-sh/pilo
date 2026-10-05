import type { Account, FindAccount, GetAccounts } from '@pilo-platform/identity';
import type { AccountDirectory, AccountProfile } from '@pilo-platform/organizations';

function toProfile(account: Account): AccountProfile {
  const { id, email, firstName, avatarUrl, locale } = account.toState();
  return { accountId: id, email, firstName, avatarUrl, locale };
}

// Connects the organizations domain to the identity domain: profiles of members and invitees.
export class IdentityAccountDirectory implements AccountDirectory {
  constructor(
    private readonly getAccounts: GetAccounts,
    private readonly findAccount: FindAccount,
  ) {}

  async profiles(accountIds: string[]): Promise<AccountProfile[]> {
    return (await this.getAccounts.execute({ accountIds })).map(toProfile);
  }

  async findByEmail(email: string): Promise<AccountProfile | null> {
    const account = await this.findAccount.execute({ email });
    return account ? toProfile(account) : null;
  }
}
