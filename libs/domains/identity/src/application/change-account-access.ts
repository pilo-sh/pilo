import type { Account } from '../domain/account.js';
import { AccountNotFoundError } from '../domain/errors.js';
import type { AccessLevel } from '../domain/identity.types.js';
import type { AccountRepository, Clock } from './identity.types.js';

// Admin: grant access to a waiting account (or put it back on the waitlist).
export class ChangeAccountAccess {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { accountId: string; access: AccessLevel }): Promise<Account> {
    const account = await this.accounts.findById(input.accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    account.changeAccess(input.access, this.clock());
    await this.accounts.saveStanding(account);
    return account;
  }
}
