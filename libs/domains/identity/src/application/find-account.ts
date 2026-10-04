import type { Account } from '../domain/account.js';
import { normalizeEmail } from '../domain/account.js';
import type { AccountRepository } from './identity.types.js';

// Admin: find an account by email (e.g. to grant access to a tester).
export class FindAccount {
  constructor(private readonly accounts: AccountRepository) {}

  execute(input: { email: string }): Promise<Account | null> {
    return this.accounts.findByEmail(normalizeEmail(input.email));
  }
}
