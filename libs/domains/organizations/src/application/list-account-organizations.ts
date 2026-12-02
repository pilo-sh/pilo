import { AccountNotFoundError } from '../domain/errors.js';
import type {
  AccountDirectory,
  MemberAccess,
  OrganizationRepository,
} from './organizations.types.js';

// Admin: the organizations an account belongs to, with its role in each (#216), oldest first.
export class ListAccountOrganizations {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly accounts: AccountDirectory,
  ) {}

  async execute(accountId: string): Promise<MemberAccess[]> {
    if ((await this.accounts.profiles([accountId])).length === 0) {
      throw new AccountNotFoundError();
    }
    return this.organizations.listForAccount(accountId);
  }
}
