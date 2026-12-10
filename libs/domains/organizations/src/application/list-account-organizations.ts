import { pageSlice, type PageRequest, type PageSlice } from '@pilo/pagination';
import { AccountNotFoundError } from '../domain/errors.js';
import type {
  AccountDirectory,
  MemberAccess,
  OrganizationRepository,
} from './organizations.types.js';

// The organizations an account belongs to, with its role in each, oldest first: for the admin
// (#216), and for an application's backend reading without a person (`organizations.read`).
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

  // One page of the same list, for the application's backend.
  async page(accountId: string, page: PageRequest): Promise<PageSlice<MemberAccess>> {
    if ((await this.accounts.profiles([accountId])).length === 0) {
      throw new AccountNotFoundError();
    }
    return pageSlice(
      await this.organizations.listPageForAccount(accountId, page, 'membership'),
      page,
    );
  }
}
