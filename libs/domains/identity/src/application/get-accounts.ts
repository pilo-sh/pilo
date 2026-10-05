import type { Account } from '../domain/account.js';
import type { AccountRepository } from './identity.types.js';

// Accounts by id, for other domains through apps/api bridges (e.g. members of an
// organization). Unknown ids are skipped.
export class GetAccounts {
  constructor(private readonly accounts: AccountRepository) {}

  execute(input: { accountIds: string[] }): Promise<Account[]> {
    return this.accounts.findByIds([...new Set(input.accountIds)]);
  }
}
