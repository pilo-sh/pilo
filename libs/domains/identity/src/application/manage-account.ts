import { AccountNotFoundError } from '../domain/errors.js';
import type { Account } from '../domain/account.js';
import type { AccountRepository, Authenticator, Clock } from './identity.types.js';

// Admin actions on an account (#216): suspend (ends its sessions), reinstate, end its sessions.
export class ManageAccount {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly authenticator: Authenticator,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async suspend(accountId: string): Promise<Account> {
    const account = await this.find(accountId);
    account.suspend(this.clock());
    await this.accounts.saveStanding(account);
    await this.authenticator.revokeSessions(accountId, 'admin');
    return account;
  }

  async reinstate(accountId: string): Promise<Account> {
    const account = await this.find(accountId);
    account.reinstate(this.clock());
    await this.accounts.saveStanding(account);
    return account;
  }

  async endSessions(accountId: string): Promise<void> {
    await this.find(accountId);
    await this.authenticator.revokeSessions(accountId, 'admin');
  }

  private async find(accountId: string): Promise<Account> {
    const account = await this.accounts.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    return account;
  }
}
