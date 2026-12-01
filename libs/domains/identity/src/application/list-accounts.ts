import { ACCOUNT_LIST_LIMITS } from './identity.constants.js';
import type { SignInMethod } from '../domain/identity.types.js';
import type {
  AccountListCriteria,
  AccountPage,
  AccountRepository,
  ListAccountsInput,
} from './identity.types.js';

// Admin: every account of the instance, newest first (#216). The query is the start of an email
// address; `access` keeps one access level.
export class ListAccounts {
  constructor(private readonly accounts: AccountRepository) {}

  async execute(input: ListAccountsInput): Promise<AccountPage> {
    const limit = Math.min(input.limit ?? ACCOUNT_LIST_LIMITS.default, ACCOUNT_LIST_LIMITS.max);
    const query = input.query?.trim();
    const criteria: AccountListCriteria = {
      // Addresses are stored lowercase (normalizeEmail); a prefix is not a whole address.
      emailPrefix: query ? query.toLowerCase() : undefined,
      access: input.access,
      status: input.status,
      before: input.before,
      limit: limit + 1,
    };
    const accounts = await this.accounts.list(criteria);
    const page = accounts.slice(0, limit);
    const methods = await this.accounts.signInMethodsOf(page.map((account) => account.id));
    return {
      items: page.map((account) => ({ account, signInMethods: methods.get(account.id) ?? [] })),
      next: accounts.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  signInMethodsOf(accountId: string): Promise<SignInMethod[]> {
    return this.accounts.signInMethods(accountId);
  }
}
